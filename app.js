const sql = require('mssql');
const config = require('./config');
const createApp = require('./server');

require('dotenv').config({ path: require('node:path').join(__dirname, '.env'), quiet: true });
const settings = config(process.env);

const pool = new sql.ConnectionPool({
  server: settings.DB_HOST,
  port: settings.DB_PORT,
  user: settings.DB_USER,
  password: settings.DB_PASSWORD,
  database: settings.DB_NAME,
  options: { encrypt: true, trustServerCertificate: false },
  pool: { max: 4, min: 0, idleTimeoutMillis: 30000 },
  connectionTimeout: 15000,
  requestTimeout: 10000
});
pool.on('error', () => console.error('Database pool error'));

// Connects on first use, so a database problem doesn't stop the server starting.
let connecting;
const db = {
  async query(text, params = {}) {
    connecting ??= pool.connect().catch(e => { connecting = null; throw e; });
    await connecting;
    const request = pool.request();
    for (const [name, value] of Object.entries(params)) {
      if (typeof value === 'number') request.input(name, sql.Int, value);
      else request.input(name, sql.NVarChar(4000), String(value));
    }
    return (await request.query(text)).recordset;
  }
};

createApp(settings, db).listen(process.env.PORT || 8080, '0.0.0.0');