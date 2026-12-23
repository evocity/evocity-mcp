const express = require('express');
const { timingSafeEqual } = require('node:crypto');
const { McpServer } = require('@modelcontextprotocol/sdk/server/mcp.js');
const { StreamableHTTPServerTransport } = require('@modelcontextprotocol/sdk/server/streamableHttp.js');
const { getJson } = require('./lib/http');
const registerTools = require('./tools');

function createServer(settings, db, get) {
  const server = new McpServer({ name: 'evocity', version: '1.0.0' });
  registerTools(server, { settings, db, get });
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