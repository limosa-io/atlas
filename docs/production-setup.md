# Production setup

Use `https://atlas.limosa.io` as the canonical origin. The local `.env.production`
is an ignored operator file; the running server reads `/opt/atlas/.env.production`
through Compose. No frontend build needs these credentials. Local editing always
works without an account. Provider configuration enables optional cloud accounts.

## Fill the local file

If it does not exist, copy `.env.production.example` to `.env.production`, set
permissions to `0600`, and replace `SESSION_SECRET` with `openssl rand -hex 32`.
Keep this secret stable between releases. Do not copy a fresh template over a
configured file. Store a recovery copy in your password manager.

Leave `PUBLIC_URL=https://atlas.limosa.io` without a trailing slash. Uncomment both
client fields for every provider you enable. Paste secrets into the local file,
not chat, Git, Docker build arguments or GitHub variables. Use single-quoted env
values when they contain `$` or `#`; do not source the file as shell code.

### GitHub

Open [Limosa's organization OAuth apps](https://github.com/organizations/limosa-io/settings/applications)
and select **New OAuth App**. For a personally owned registration, use
[create an OAuth app](https://github.com/settings/applications/new) or
[manage existing OAuth apps](https://github.com/settings/developers).

In the owning GitHub organization/account, open Settings → Developer settings →
OAuth apps → New OAuth App. Name it **Limosa Atlas**, set homepage
`https://atlas.limosa.io`, and authorization callback
`https://atlas.limosa.io/api/auth/github/callback`. Copy Client ID into
`GITHUB_CLIENT_ID`; generate a client secret for `GITHUB_CLIENT_SECRET`.
Device flow is not needed. This is an OAuth app, not a PAT or Actions token.
Atlas requests `user:email`, uses the numeric GitHub user ID, requires a verified
primary email and does not store access/refresh tokens. Token expiration can stay
enabled because GitHub is used only during sign-in. No repository scope is needed.

Sources: [register an OAuth app](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/creating-an-oauth-app),
[authorization flow](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps),
[email API](https://docs.github.com/en/rest/users/emails).

### Microsoft

Open [Microsoft Entra app registrations](https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/ApplicationsListBlade)
and select **New registration**, or select an existing app to edit its
**Authentication** and **Certificates & secrets** settings. Switch to the intended
directory first.

In Microsoft Entra admin center → App registrations → New registration, create
**Limosa Atlas**. For a public service supporting work/school and personal accounts,
choose the corresponding account type and keep `MICROSOFT_TENANT=common`.
For work/school accounts only, choose multiple organizational tenants and use
`organizations`; for one organization, choose single tenant and use its tenant UUID.
This setting only restricts Microsoft login, not Google/GitHub/email registration.

Add a **Web** redirect URI (server callback, not SPA):
`https://atlas.limosa.io/api/auth/microsoft/callback`. Copy Application (client) ID
to `MICROSOFT_CLIENT_ID`. Under Certificates & secrets, create a client secret and
copy its **Value**, not its Secret ID, into `MICROSOFT_CLIENT_SECRET`. Record its
expiry and rotate before then. Atlas requests `openid email profile`; it does not
need directory-wide Graph application permissions, implicit flow or a public client.

Sources: [app registration](https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app),
[Web redirect URI](https://learn.microsoft.com/en-us/entra/identity-platform/how-to-add-redirect-uri).

### Google

Open [Google Auth Platform — Clients](https://console.cloud.google.com/auth/clients)
to create or edit the OAuth client. Select the intended Cloud project first.
Related setup pages: [Branding](https://console.cloud.google.com/auth/branding),
[Audience and test users](https://console.cloud.google.com/auth/audience), and
[Data Access / scopes](https://console.cloud.google.com/auth/scopes).

In Google Cloud / Google Auth Platform, choose or create a project, configure
branding (**Limosa Atlas**, support/developer contact, `limosa.io` domain) and
choose the audience. External permits users outside your Workspace organization;
while testing, add test users, then complete applicable publishing/verification
requirements before public launch. Create an OAuth client of type **Web application**.
Add redirect URI `https://atlas.limosa.io/api/auth/google/callback` and copy its
Client ID and Client secret to `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
Atlas uses server redirects and `openid email profile`; no browser client secret,
service account, Gmail or Drive access is needed.

Source: [Google OpenID Connect setup](https://developers.google.com/identity/openid-connect/openid-connect).

### Email and other settings

Email magic links are optional if you use SSO. Atlas sends them exclusively via
**Scaleway Transactional Email's REST API**; no SMTP credentials are used.

1. Open [Scaleway Transactional Email](https://console.scaleway.com/transactional-email),
   choose the intended project and the **Paris (`fr-par`)** mail region. Register
   your sending domain (for example `limosa.io`) and complete the DNS verification
   records shown by Scaleway, including SPF/DKIM and the applicable DMARC setup.
2. In [Scaleway IAM](https://console.scaleway.com/iam), create a dedicated application,
   grant it mail-send access only to that project, and generate its API key.
   Use the **secret key**, not the access key, as `SCW_TEM_SECRET_KEY`. Keep this
   credential separate from Terraform/VM provisioning keys.
3. Set `SCW_TEM_PROJECT_ID` to the project's UUID, `SCW_TEM_REGION=fr-par`, and
   `MAIL_FROM='Limosa Atlas <no-reply@limosa.io>'` (or your verified sender).
   This is the mail region, independent of the VM's location.
4. Keep `MAIL_MONTHLY_LIMIT=300` to cap send attempts at the included monthly
   allowance (0 disables sending). Failed attempts count too.
5. Run `npm run check:env`, then transfer the configuration with the next release.
   After deployment, request a sign-in link and verify receipt and one-time use.
   API acceptance only confirms queuing, not delivery to the inbox.

The runtime sends HTTPS POST requests to
`https://api.scaleway.com/transactional-email/v1alpha1/regions/fr-par/emails`
with `X-Auth-Token`. It does not need `SCW_ACCESS_KEY`, SMTP ports or a mail webhook.
`SMTP_URL` is obsolete and the environment checker rejects it.

Sources: [Scaleway send-email API](https://www.scaleway.com/en/developers/api/transactional-email/emails),
[create a dedicated mail API key](https://www.scaleway.com/en/docs/transactional-email/how-to/generate-api-keys-for-tem-with-iam/).

No database password is required: SQLite uses a persistent Docker volume. Compose
sets the database path, port and trusted proxy count; the release profile controls
worker/memory/request limits. Infrastructure credentials (`SCW_ACCESS_KEY` / `SCW_SECRET_KEY`), SSH keys and
Terraform variables belong outside the application environment. No OpenAI key,
Stripe key or separately generated MCP secret is needed for current functionality.

## Validate and deploy later

```sh
npm run check:env
# After building a unique image and provisioning the host, when ready to deploy:
./deploy/scaleway/deploy.sh --apply root@INSTANCE_IP atlas:release-YYYYMMDD-1 standard --env-file .env.production
# Later code-only releases preserve the host configuration:
./deploy/scaleway/deploy.sh --apply root@INSTANCE_IP atlas:release-YYYYMMDD-2 standard
```

The optional file is validated locally, transferred over SSH with verified host
keys, and installed with mode `0600`. Existing releases are backed up before
replacement; the previous environment is retained as `previous-production.env`
(root-only). The option replaces the **whole file**, not selected keys. Preserve
SESSION_SECRET and all still-needed credentials. Configuration changes enter the
release checksum and cause Compose to reconcile the app even with the same image.
Validation checks structure only, not provider credentials or inbox delivery.

The host needs working DNS, inbound 80/443 for HTTPS, restricted SSH access,
persistent storage, scheduled off-host backups and disk/health monitoring. See the
[Scaleway runbook](../deploy/scaleway/README.md). After deployment, test each enabled
provider, explicit account linking, cloud save/reload and MCP authorization.
Matching email addresses are never silently merged across provider accounts.

## Automatic GitHub deployment

Pushes to `main` now build, test and deploy through
[the production workflow](https://github.com/limosa-io/atlas/actions/workflows/production.yml).
Pull requests run checks without production credentials. The deploy job uses a
restricted SSH key from the `production` environment and a fixed host-side command.
OAuth/mail/session settings stay in `/opt/atlas/.env.production`; they are not
GitHub secrets or image build inputs. Future code releases preserve them.

Use the explicit operator `--env-file` deployment option above when changing
runtime credentials. See [production operations](operations.md) for branch
protection, deployment restrictions, cost limits and recovery.
