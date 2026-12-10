# Configuration

Backend startup and migrations select `.env.production` only when `NODE_ENV=production` is already set in the process. All other modes select `.env`. Injected process variables take precedence. Production never falls back to `.env`; it requires an HTTPS public URL and a non-placeholder session secret.

Vite environment-file loading is disabled with `envDir: false` in both frontend builds. The frontend calls same-origin routes and currently needs no public build variables. Backend secrets must never use a `VITE_` name. The environment templates contain placeholders and actual environment files are ignored by Git and Docker.

| Variable                  | Classification                      | Default / purpose                                              | GitHub environment mapping |
| ------------------------- | ----------------------------------- | -------------------------------------------------------------- | -------------------------- |
| `NODE_ENV`                | Backend non-secret runtime          | development; set production explicitly                         | Variable                   |
| `PORT`                    | Backend non-secret runtime          | 3001                                                           | Variable                   |
| `PUBLIC_URL`              | Backend non-secret runtime          | http://localhost:5183; canonical browser/OAuth origin          | Variable                   |
| `DATABASE_PATH`           | Backend non-secret runtime          | data/archimate.sqlite; persistent local volume in production   | Variable                   |
| `BODY_LIMIT`              | Backend non-secret runtime          | 25000000 bytes; request bound                                  | Variable                   |
| `SESSION_SECRET`          | Backend secret                      | At least 32 random characters; production rejects placeholders | Secret                     |
| `GOOGLE_CLIENT_ID`        | Backend non-secret runtime          | Optional OAuth client ID                                       | Variable                   |
| `GOOGLE_CLIENT_SECRET`    | Backend secret                      | Optional OAuth client credential                               | Secret                     |
| `MICROSOFT_CLIENT_ID`     | Backend non-secret runtime          | Optional OAuth client ID                                       | Variable                   |
| `MICROSOFT_CLIENT_SECRET` | Backend secret                      | Optional OAuth client credential                               | Secret                     |
| `MICROSOFT_TENANT`        | Backend non-secret runtime          | common; tenant domain or ID may be pinned                      | Variable                   |
| `SMTP_URL`                | Backend secret                      | SMTP URL including credentials                                 | Secret                     |
| `MAIL_FROM`               | Backend non-secret runtime          | Sender name and address                                        | Variable                   |
| None currently            | Public frontend build configuration | Same-origin API; no injected build values                      | None                       |

Register provider callbacks at `PUBLIC_URL/api/auth/google/callback` and `PUBLIC_URL/api/auth/microsoft/callback`. Google requires a verified email. Provider accounts with an existing email must be explicitly linked from an authenticated account; they are not merged by email alone.

Browser sessions expire after seven days. Magic links expire after 15 minutes and require confirmation before one-time consumption. MCP codes expire after five minutes, tokens after one hour. Reauthorize after token expiry; refresh tokens are not issued. SQLite busy timeout is five seconds. Model workers have a 30-second limit, two concurrent jobs and a queue of 20.

Deployment automation may read `.env.production` locally and map each key according to this manifest. Never upload that file or store credentials as ordinary GitHub variables. No GitHub or live runtime configuration was changed by this implementation.
