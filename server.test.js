const test = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('@modelcontextprotocol/sdk/client/index.js');
const { StreamableHTTPClientTransport } = require('@modelcontextprotocol/sdk/client/streamableHttp.js');
const config = require('./config');
const createApp = require('./server');

const env = {
  ...require('dotenv').parse(require('fs').readFileSync('.env.example')),
  MCP_TOKEN: 'a'.repeat(64), DB_PASSWORD: 'pass', GITHUB_TOKEN: 'github', LARAVEL_TOKEN: 'api'
};

test('rejects unsafe configuration', () => {
  for (const invalid of [
    { DB_TABLES: '{"products":["*"]}' }, { MCP_TOKEN: '' },
    { LARAVEL_ROUTES: '{"test":"//evil.example"}' }, { LARAVEL_URL: 'http://app.example.com' }
  ]) assert.throws(() => config({ ...env, ...invalid }));
});

test('authenticated MCP client reads only configured resources', async t => {
  const queries = [], requests = [];
  const db = { query: async (...args) => { queries.push(args); return [[{ id: 1 }]]; } };
  const app = createApp(config(env), db, async (url, token) => {
    requests.push([url, token]);
    if (url.includes('/contents/')) return { encoding: 'base64', content: 'aGk=' };
    return [];
  });
  const http = app.listen(0, '127.0.0.1');
  await require('node:events').once(http, 'listening');
  t.after(() => http.close());
  const url = new URL('http://127.0.0.1:' + http.address().port + '/mcp');
  const headers = { Authorization: 'Bearer ' + env.MCP_TOKEN };
  assert.equal((await fetch(url)).status, 401);
  assert.equal((await fetch(url, { headers: { ...headers, Origin: 'https://evil.example' } })).status, 403);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(url, { requestInit: { headers } }));
  t.after(() => client.close());
  assert.equal((await client.listTools()).tools.length, 6);
  const call = (name, args = {}) => client.callTool({ name, arguments: args });
  assert.equal((await call('database_schema')).content[0].text, env.DB_TABLES);
  for (const args of [{ table: 'users' }, { table: 'products', limit: 51 }])
    assert.ok((await call('database_rows', args)).isError);
  assert.ok((await call('laravel_get', { route: 'admin' })).isError);
  assert.ok((await call('github_contents', { path: '../private' })).isError);
  assert.equal(queries.length + requests.length, 0);
  assert.equal((await call('database_rows', { table: 'products' })).content[0].text, '[{"id":1}]');
  assert.equal(queries[0][0].sql, 'SELECT `id`, `name`, `price` FROM `products` LIMIT ?');
  assert.deepEqual(queries[0][1], [10]);
  await call('laravel_get', { route: 'products' });
  assert.deepEqual(requests[0], ['https://app.example.com/api/products', 'api']);
  assert.equal((await call('github_contents', { path: 'README.md' })).content[0].text, '"hi"');
  assert.deepEqual(requests[1], ['https://api.github.com/repos/owner/repository/contents/README.md', 'github']);
  for (const name of ['github_commits', 'github_issues'])
    assert.equal((await call(name)).content[0].text, '[]');
});
