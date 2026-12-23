const { z } = require('zod');
const makeRead = require('../lib/read');

// One line per group. Comment a line out to switch that group off.
const groups = [
  require('./database'),
//   require('./github'),
//   require('./laravel')
];

module.exports = function registerTools(server, { settings, db, get }) {
  const ctx = {
    z, settings, db, get,
    read: makeRead(server),
    limit: z.number().int().min(1).max(50).default(10)
  };
  for (const register of groups) register(ctx);
};