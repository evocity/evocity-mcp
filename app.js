const mysql = require('mysql2/promise');
const config = require('./config');
const createApp = require('./server');

require('dotenv').config({ path: require('node:path').join(__dirname, '.env'), quiet: true });
const settings = config(process.env);
const pool = mysql.createPool({
  host: settings.DB_HOST, port: settings.DB_PORT, user: settings.DB_USER,
  password: settings.DB_PASSWORD, database: settings.DB_NAME,
  connectionLimit: 4, queueLimit: 16, supportBigNumbers: true, bigNumberStrings: true
});
createApp(settings, pool).listen(process.env.PORT || 3000, '127.0.0.1');
