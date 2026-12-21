const { z } = require('zod');

const identifier = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,63}$/);
const mapping = (value) => z.string().transform(raw => {
    try { return JSON.parse(raw); } catch { return null; }
  })
  .pipe(z.record(identifier, value).refine(map => Object.keys(map).length > 0));
const origin = z.string().refine(value => {
  const url = URL.parse(value);
  return url && url.origin === value && (url.protocol === 'https:' ||
    (url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)));
});
const secret = z.string().min(1);

function config(env) {
  const schema = z.object({
    MCP_TOKEN: z.string().regex(/^[a-f0-9]{64}$/i),
    MCP_ORIGIN: origin,
    DB_HOST: secret,
    DB_PORT: z.coerce.number().int().min(1).max(65535).default(1433),
    DB_USER: secret,
    DB_PASSWORD: secret,
    DB_NAME: secret,
    DB_TABLES: mapping(z.array(identifier).min(1)).optional(),
    DB_EXCLUDE: z.string().default('').transform(raw =>
      raw.split(',').map(s => s.trim().toLowerCase()).filter(Boolean)),
    GITHUB_REPO: z.string().regex(/^[\w-]+\/[\w-][\w.-]*$/),
    GITHUB_TOKEN: secret,
    LARAVEL_URL: origin,
    LARAVEL_TOKEN: secret,
    LARAVEL_ROUTES: mapping(z.string().regex(/^\/[\w-]+(?:\/[\w-]+)*$/))
  });
  const result = schema.safeParse(env);
  if (!result.success) {
    throw Error('Check environment settings for ' +
      result.error.issues.map(issue => issue.path[0]).join(', '));
  }
  return result.data;
}

module.exports = config;