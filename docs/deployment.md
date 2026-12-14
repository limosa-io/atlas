# Deployment and recovery

Run one backend instance on a host with a persistent local filesystem. SQLite uses foreign keys, WAL and a five-second busy timeout. Do not mount the database on a shared network filesystem or an ephemeral container layer. PostgreSQL would require an explicit future migration; this release has no dual-database mode.

## Link previews

The web homepage uses absolute URLs for atlas.limosa.io in `apps/web/index.html`. If you deploy under another domain, update the Open Graph and Twitter image URLs and `og:url`. The preview uses the built-in customer service example. After publishing, check the homepage in [LinkedIn Post Inspector](https://www.linkedin.com/post-inspector/).

## Build and start

```sh
npm ci
npm run build
cp .env.production.example .env.production
# Replace the URL, sender and secret; configure optional login providers and Scaleway Transactional Email.
NODE_ENV=production npm run migrate
NODE_ENV=production npm start
```

The backend serves the compiled frontend, MCP App resources, API and OAuth endpoints. Put a TLS reverse proxy in front of port 3001. Route the full public origin to this instance; no frontend API URL is baked into the build. Set `PUBLIC_URL` to that exact HTTPS origin.

The container path is:

```sh
docker compose build
docker compose up -d
```

Compose injects `.env.production` at runtime and mounts `archimate-data` at `/data`. Actual environment files are excluded from the build context. Migrations run during startup before accepting traffic. The container runs as the Node user. Do not scale this Compose service to multiple instances.

Provider callbacks and MCP access require a public HTTPS URL and configured credentials. Live provider sign-in, email delivery, vendor re-import and production deployment have not been verified by the local test suite.

## Online backup

Use SQLite's backup API. Copying only the active `.sqlite` file can omit WAL transactions.

```sh
NODE_ENV=production npm run backup -- /secure-backups/archimate-2026-12-09.sqlite
```

Inside the image, use the compiled script and a separately mounted backup directory:

```sh
docker compose exec app node dist/server/scripts/backup.js /backups/archimate.sqlite
```

The `/backups` mount is not included in the example Compose file; add a host backup directory with write access for the Node user. Protect backups as account and project data. Retain multiple generations and copy completed backups off-host.

## Restore

1. Stop the application and retain the current database, WAL and SHM files together for rollback.
2. Restore to a new path; the restore command refuses to overwrite an existing destination.
3. Set `DATABASE_PATH` to the new file and ensure the runtime user owns it.
4. Start the application, verify health, sign in, and open a known project before restoring public traffic.

```sh
npm run restore -- /secure-backups/archimate.sqlite /data/restored.sqlite
NODE_ENV=production npm run migrate
NODE_ENV=production npm start
```

Restore checks SQLite integrity and foreign keys before copying. The integration suite backs up a live database, closes and reopens it, restores the backup, and checks a known project. This verifies database recovery locally; it does not verify host snapshots or remote backup retention.

## Operations

`GET /api/health` is the readiness endpoint. Monitor disk space and backup age. Model versions and mutation records currently have no automatic retention policy; size the volume and archive deliberately. Logs exclude authorization headers, cookies, request bodies and query strings. Do not enable body logging at the proxy.

Authentication and OAuth routes are rate limited. XML rejects DTDs/entities, and ZIP extraction is bounded by size, entry count and path checks. Imported markup is never mounted as HTML. Expensive MCP analysis and conversion run in bounded worker threads.


OAuth renewal uses migration `0002.sql`, applied automatically on startup (or by
`npm run migrate`). It adds client grant metadata and refresh-token storage while
preserving existing accounts, clients and grants. Include the migrations directory
in the deployment and take the normal database backup before upgrading. Existing
clients must register with `refresh_token` support to receive refresh tokens.

## Prepared Scaleway deployment

See [the single-instance runbook](../deploy/scaleway/README.md) and its standalone
Compose/Caddy configuration. It uses a prebuilt image, private backend port,
persistent SQLite, automatic HTTPS, compression and hashed-asset caching on one
DEV1-S. It includes cost assumptions, resource budgets, backup mounts and manual
upgrade/recovery steps. It is not combined with the root development Compose file.
Production is provisioned explicitly; application releases now deploy automatically
from `main`. See [production operations](operations.md).

The planned public origin is `https://atlas.limosa.io`. The Scaleway directory now
includes stateful Terraform provisioning and explicitly invoked release scripts.
They preserve SQLite volumes and session secrets, back up before updates and skip
unchanged releases. See the runbook for Terraform state ownership, optional DNS,
small-instance configuration and the remaining off-host-backup requirement.

Follow [production setup](production-setup.md) to fill `.env.production` and transfer it with the first release. Subsequent releases reuse the server file unless `--env-file` is explicitly supplied.
