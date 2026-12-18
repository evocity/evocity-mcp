# EvoCity MCP

A stateless Streamable HTTP server for a trusted MCP client. Anyone with its bearer token can read all configured resources. Use separate deployments for different access levels.

## cPanel deployment

1. Use a host with Node.js 22 or 24 and Passenger. Create a dedicated HTTPS subdomain such as `mcp.example.com`. Keep the application directory (for example `/home/ACCOUNT/evocity-mcp`) outside public_html and separate from the web document root.
2. Extract the deployment ZIP into that application directory. If deploying from Git, use the project directory directly. In cPanel's **Setup Node.js App** or **Application Manager**, register that path at the subdomain root in production mode. Use **app.js** as the startup file. See [cPanel's Node.js guide](https://docs.cpanel.net/knowledge-base/web-services/how-to-install-a-node.js-application/).
3. Set all variables from `.env.example` in the application settings, or copy it to `.env` beside app.js and run `chmod 600 .env`. In cPanel fields enter JSON without the surrounding single quotes. Never upload credentials to Git. Leave PORT to the host.
4. Run **Run NPM Install** or **Enable Dependencies**, or run `npm ci --omit=dev` in the application's Node environment. Restart the app after configuration changes.
5. Visit `https://mcp.example.com/health`. The expected response is `{"status":"ok"}`. This checks the process only. A request to /mcp without credentials should return 401. Ensure the proxy passes the Authorization header and enforces HTTPS.

## Access settings

- **MCP** — Generate a separate MCP_TOKEN with `openssl rand -hex 32`. MCP_ORIGIN is the exact allowed browser origin, normally `https://mcp.example.com` without a trailing slash. Native clients may omit Origin. Browser clients requiring cross-origin access are unsupported.
- **MySQL or MariaDB** — Use a dedicated SELECT-only user on the same host. This configuration assumes a local database connection without TLS. Include cPanel account prefixes where applicable. Set DB_TABLES to a JSON object like `{"products":["id","name","price"]}`. Every row in those columns is eligible for reading. Use restricted views to enforce row filters. Exclude credentials, personal data and large blobs. No arbitrary SQL is accepted.
- **GitHub** — Set GITHUB_REPO to `owner/repository`. Use a fine-grained token restricted to that repository with read access to Contents, Issues and Metadata. The entire default branch is readable, including any committed secrets. Use a repository suitable for that scope.
- **Laravel** — Set LARAVEL_URL to the HTTPS origin without a trailing slash. Use a separate read-only bearer token accepted by your existing Laravel API. Map names to existing JSON GET paths in LARAVEL_ROUTES, for example `{"products":"/api/products"}`. Only include endpoints without side effects. Enforce authorization in Laravel and paginate large responses there. This project does not add Laravel routes or run Artisan.

## Connect and verify

Use an MCP client supporting Streamable HTTP with custom headers. Set the URL to `https://mcp.example.com/mcp` and the header to `Authorization: Bearer YOUR_MCP_TOKEN`. Clients requiring OAuth discovery need an additional authentication layer.

| Tool | Example arguments | Result |
| --- | --- | --- |
| database_schema | `{}` | Configured table and column list |
| database_rows | `{"table":"products","limit":1}` | Sample rows |
| github_commits | `{"limit":3}` | Recent commits |
| github_issues | `{}` | Open issues and pull requests |
| github_contents | `{"path":"README.md"}` | UTF-8 file or directory listing |
| laravel_get | `{"route":"products"}` | JSON from the mapped route |

Run database_rows, github_commits and laravel_get with your own names to verify live access. Limits default to 10 and allow 1–50. Upstream HTTP bodies and tool results are capped at 256 KiB. Treat returned content as untrusted data.

## Local development

Use Node.js 22 or 24. Run `npm ci` and `npm test` for local MCP tests with simulated services. For a live local run, configure .env with MCP_ORIGIN set to `http://127.0.0.1:3000`, then run `npm start` and connect to `http://127.0.0.1:3000/mcp`.
