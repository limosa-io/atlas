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
| `GITHUB_CLIENT_ID`        | Backend non-secret runtime          | Optional GitHub OAuth app ID                                   | Variable                   |
| `GITHUB_CLIENT_SECRET`    | Backend secret                      | Optional GitHub OAuth app credential                           | Secret                     |
| `GOOGLE_CLIENT_ID`        | Backend non-secret runtime          | Optional OAuth client ID                                       | Variable                   |
| `GOOGLE_CLIENT_SECRET`    | Backend secret                      | Optional OAuth client credential                               | Secret                     |
| `MICROSOFT_CLIENT_ID`     | Backend non-secret runtime          | Optional OAuth client ID                                       | Variable                   |
| `MICROSOFT_CLIENT_SECRET` | Backend secret                      | Optional OAuth client credential                               | Secret                     |
| `MICROSOFT_TENANT`        | Backend non-secret runtime          | common; tenant domain or ID may be pinned                      | Variable                   |
| `SCW_TEM_SECRET_KEY`      | Backend secret                      | Dedicated Scaleway API key for sending mail                      | Secret                     |
| `SCW_TEM_PROJECT_ID`      | Backend non-secret runtime          | Scaleway project UUID containing the verified sending domain     | Variable                   |
| `SCW_TEM_REGION`          | Backend non-secret runtime          | fr-par; Transactional Email API region                           | Variable                   |
| `MAIL_FROM`               | Backend non-secret runtime          | Sender name and address                                        | Variable                   |
| None currently            | Public frontend build configuration | Same-origin API; no injected build values                      | None                       |

Register provider callbacks at `PUBLIC_URL/api/auth/google/callback` , `PUBLIC_URL/api/auth/microsoft/callback` and `PUBLIC_URL/api/auth/github/callback`. Google requires a verified email. GitHub requires a verified primary email and uses its numeric user ID as identity; GitHub access tokens are not stored. Provider accounts with an existing email must be explicitly linked from an authenticated account; they are not merged by email alone.

Browser sessions expire after seven days. Magic links expire after 15 minutes and require confirmation before one-time consumption. MCP codes expire after five minutes, tokens after one hour. Reauthorize after token expiry; refresh tokens are not issued. SQLite busy timeout is five seconds. Model workers have a 30-second limit, two concurrent jobs and a queue of 20.

Deployment automation may read `.env.production` locally and map each key according to this manifest. Never upload that file or store credentials as ordinary GitHub variables. The active deployment uses the host-managed runtime configuration described in `operations.md`.

`TRUST_PROXY_HOPS` is a backend non-secret runtime variable, default `0` (disabled),
accepting only `0` or `1`. The Scaleway Compose stack forces `1` because the app
has no published port and all traffic comes through Caddy. Never enable this on
an application reachable directly by untrusted clients; forwarded IPs affect rate
limits. `ATLAS_IMAGE` is a deployment-only image reference, used by that Compose
stack and not parsed by the application.

For provider registration and the recommended server-managed secret flow, see [production setup](production-setup.md). The GitHub mapping above is available for a future CI-managed configuration; the current release script uses the host environment and only replaces it with an explicit `--env-file PATH`.

Email sign-in uses the Scaleway Transactional Email REST API only. Set both
`SCW_TEM_SECRET_KEY` and `SCW_TEM_PROJECT_ID` plus a valid `MAIL_FROM` on a
verified sending domain. Partial mail configuration is rejected. `SMTP_URL` is
no longer supported. Delivery uses a 10-second timeout, no redirects or automatic
retries, and a send-before deadline matching the login token expiry. Failed sends
invalidate the token; API acceptance is not proof of inbox delivery.

`MAIL_MONTHLY_LIMIT` defaults to 300 global send attempts per UTC calendar month
(0 disables sending). SQLite migration 0003 persists and atomically reserves
attempts before API calls; failures count too, so retries cannot evade the cap.
SSO and local editing remain available when the budget is exhausted.
