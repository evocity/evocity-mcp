const express = require('express');
const mysql = require('mysql2/promise');
const { timingSafeEqual } = require('node:crypto');
const { z } = require('zod');
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');

const maxBytes = 256 * 1024;
async function getJson(url, token) {
  const response = await fetch(url, {
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw Error('Upstream request failed');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > maxBytes) throw Error('Response too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}

function createServer(settings, db, get) {
  const server = new McpServer({ name: 'evocity', version: '1.0.0' });
  function read(name, description, inputSchema, run) {
    server.registerTool(name, {
      description, inputSchema, annotations: { readOnlyHint: true }
    }, async args => {
      try {
        const text = JSON.stringify(await run(args));
        if (Buffer.byteLength(text) > maxBytes) throw Error('Result too large');
        return { content: [{ type: 'text', text }] };
      } catch {
        console.error('Read failed for ' + name);
        return { isError: true, content: [{ type: 'text',
          text: 'Read failed. Check access, service availability and result size.' }] };
      }
    });
  }

  const limit = z.number().int().min(1).max(50).default(10);
  const tables = settings.DB_TABLES;
  read('database_schema', 'List permitted tables and columns', {}, () => tables);
  read('database_rows', 'Read selected columns from an approved table', {
    table: z.enum(Object.keys(tables)), limit
  }, async ({ table, limit }) => {
    const columns = tables[table].map(col => mysql.escapeId(col)).join(', ');
    const sql = 'SELECT ' + columns + ' FROM ' + mysql.escapeId(table) + ' LIMIT ?';
    const [rows] = await db.query({ sql, timeout: 10000 }, [limit]);
    return rows;
  });

  const github = path => get('https://api.github.com/repos/' +
    settings.GITHUB_REPO + path, settings.GITHUB_TOKEN);
  read('github_commits', 'List recent commits on the default branch', { limit },
    async ({ limit }) => (await github('/commits?per_page=' + limit))
      .map(({ sha, commit, html_url }) => ({ sha, message: commit.message, url: html_url })));
  read('github_issues', 'List open issues and pull requests', { limit },
    async ({ limit }) => (await github('/issues?state=open&per_page=' + limit))
      .map(({ number, title, html_url }) => ({ number, title, url: html_url })));
  read('github_contents', 'List a directory or read a small UTF-8 file', {
    path: z.string().max(500).default('').refine(path => !path ||
      path.split('/').every(part => part && part !== '.' && part !== '..' && !part.includes('\\')))
  }, async ({ path }) => {
    const result = await github('/contents/' + path.split('/').map(encodeURIComponent).join('/'));
    if (Array.isArray(result)) return result.map(({ path, type }) => ({ path, type }));
    if (result.encoding !== 'base64') throw Error('Unsupported file');
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(result.content, 'base64'));
  });

  const routes = settings.LARAVEL_ROUTES;
  read('laravel_get', 'Read JSON from a configured Laravel API endpoint', {
    route: z.enum(Object.keys(routes))
  }, ({ route }) => get(settings.LARAVEL_URL + routes[route], settings.LARAVEL_TOKEN));
  return server;
}

function createApp(settings, db, get = getJson) {
  const app = express();
  const expected = Buffer.from('Bearer ' + settings.MCP_TOKEN);
  app.disable('x-powered-by');
  app.get('/health', (_, res) => res.json({ status: 'ok' }));
  app.use('/mcp', (req, res, next) => {
    const origin = req.get('origin');
    if (origin !== undefined && origin !== settings.MCP_ORIGIN) return res.sendStatus(403);
    const supplied = Buffer.from(req.get('authorization') || '');
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      return res.set('WWW-Authenticate', 'Bearer').sendStatus(401);
    }
    next();
  });
  app.post('/mcp', express.json({ limit: '64kb' }), async (req, res) => {
    const server = createServer(settings, db, get);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined, enableJsonResponse: true
    });
    res.on('close', () => server.close().catch(() => console.error('MCP close failed')));
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });
  app.all('/mcp', (_, res) => res.set('Allow', 'POST').sendStatus(405));
  app.use((err, req, res, next) => {
    if (res.headersSent) return res.end();
    res.sendStatus([400, 413, 415].includes(err.status) ? err.status : 500);
  });
  return app;
}

module.exports = createApp;
