module.exports = ({ z, read, limit, settings, db }) => {
  const esc = name => '[' + name.replace(/]/g, ']]') + ']';
  const excluded = settings.DB_EXCLUDE ?? [];
  // DB_EXCLUDE accepts: table, schema.table, table.column or schema.table.column
  const blocked = (...parts) => excluded.includes(parts.join('.').toLowerCase());

  // Tables and columns the SQL user can see, minus what DB_EXCLUDE hides.
  async function visible() {
    const rows = await db.query(
      'SELECT c.TABLE_SCHEMA AS s, c.TABLE_NAME AS t, c.COLUMN_NAME AS c ' +
      'FROM INFORMATION_SCHEMA.COLUMNS c ' +
      'JOIN INFORMATION_SCHEMA.TABLES x ON x.TABLE_SCHEMA = c.TABLE_SCHEMA ' +
      'AND x.TABLE_NAME = c.TABLE_NAME AND x.TABLE_TYPE = \'BASE TABLE\' ' +
      'ORDER BY c.TABLE_SCHEMA, c.TABLE_NAME, c.ORDINAL_POSITION');
    const map = {};
    for (const { s, t, c } of rows) {
      if (blocked(t) || blocked(s, t) || blocked(t, c) || blocked(s, t, c)) continue;
      (map[s + '.' + t] ??= []).push(c);
    }
    return map;
  }

  // Checks "schema.table" against the visible list.
  async function target(table) {
    const columns = (await visible())[table];
    if (!columns) throw Error('Unknown table');
    const [schema, name] = table.split('.');
    return { columns, from: esc(schema) + '.' + esc(name) };
  }

  const ops = {
    equals: '=', not_equals: '<>',
    greater: '>', greater_or_equal: '>=', less: '<', less_or_equal: '<=',
    contains: 'LIKE', starts_with: 'LIKE'
  };
  const likeEscape = v => v.replace(/[\\%_\[]/g, '\\$&');

  // Builds "[column] op @value". The column must be one the user may see.
  function where(columns, column, op, value) {
    if (!columns.includes(column)) throw Error('Unknown column');
    let v = value;
    if (op === 'contains') v = '%' + likeEscape(value) + '%';
    if (op === 'starts_with') v = likeEscape(value) + '%';
    const like = ops[op] === 'LIKE';
    return { clause: esc(column) + ' ' + ops[op] + ' @value' + (like ? " ESCAPE '\\'" : ''), value: v };
  }

  const tableName = z.string().max(260).regex(/^[A-Za-z0-9_]+\.[A-Za-z0-9_]+$/);
  const colName = z.string().regex(/^[A-Za-z0-9_]+$/).max(128);
  const opName = z.enum(Object.keys(ops));
  const valueText = z.string().max(200);

  read('database_schema', 'List readable tables and columns', {}, visible);

  read('database_rows', 'Read the first rows of a readable table, written as schema.table', {
    table: tableName, limit
  }, async ({ table, limit }) => {
    const { columns, from } = await target(table);
    return db.query('SELECT TOP (@limit) ' + columns.map(esc).join(', ') + ' FROM ' + from, { limit });
  });

  read('database_count', 'Count rows in a readable table, optionally filtered by one column', {
    table: tableName, column: colName.optional(), op: opName.optional(), value: valueText.optional()
  }, async ({ table, column, op, value }) => {
    const { columns, from } = await target(table);
    if (column === undefined && op === undefined && value === undefined) {
      const rows = await db.query('SELECT COUNT_BIG(*) AS total FROM ' + from);
      return { total: Number(rows[0].total) };
    }
    if (!column || !op || value === undefined) throw Error('A filter needs column, op and value');
    const w = where(columns, column, op, value);
    const rows = await db.query('SELECT COUNT_BIG(*) AS total FROM ' + from + ' WHERE ' + w.clause, { value: w.value });
    return { total: Number(rows[0].total) };
  });

  read('database_find', 'Find rows where one column matches a value. Operators: ' + Object.keys(ops).join(', '), {
    table: tableName, column: colName, op: opName, value: valueText, limit
  }, async ({ table, column, op, value, limit }) => {
    const { columns, from } = await target(table);
    const w = where(columns, column, op, value);
    return db.query('SELECT TOP (@limit) ' + columns.map(esc).join(', ') + ' FROM ' + from +
      ' WHERE ' + w.clause, { limit, value: w.value });
  });
};