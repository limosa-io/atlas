# Atlas production operations

Production: https://atlas.limosa.io. Scaleway project `limosa-atlas`, one DEV1-S
in `fr-par-1`, 20 GB local SSD, one IPv4, SQLite and Caddy. No managed database,
load balancer, paid runner, autoscaling or automatic VM upgrades.

## Release pipeline

`.github/workflows/production.yml` checks pull requests and pushes to `main`.
Successful `main` builds automatically deploy the image tagged with that commit.
The built Docker image must also pass a browser import/export smoke check before
it can become a release artifact.
Manual dispatch is also allowed on `main`. Fork/PR builds never access the
production environment or upload production artifacts. Build/test and deploy
use separate disposable GitHub-hosted runners; deploy does not check out or run
repository code. The image artifact expires after one day.

The `production` environment has only `ATLAS_DEPLOY_KEY` as a secret and the
host/verified host key as variables. It permits only the `main` branch. Runtime
OAuth, mail and session secrets remain in `/opt/atlas/.env.production`, mode 0600.
CI cannot upload an environment file or execute an arbitrary shell command.
Actions are pinned by commit SHA, default tokens are read-only, and checkout
credentials are not persisted. External contributors require workflow approval.
Secret scanning and push protection are enabled. `main` requires successful
`Build and test`, a review and resolved conversations for normal merges;
repository administrators retain their GitHub bypass for direct maintenance.
Only trusted maintainers should have write/admin access: approved app code can
necessarily access its own runtime credentials.

SSH port 22 is restricted by the cloud firewall to the operator's configured IP.
Port 2222 admits only `atlas-deploy`, with key authentication, no terminal or
forwarding, and a forced root-owned deployment command. That command accepts only
a 40-character commit SHA and an image archive with exactly its matching Atlas
tag. It verifies the revision label and uses fixed host Compose configuration.
It backs up existing SQLite before replacing the app and checks HTTPS health.
Failed health checks stop the release; schema changes are never automatically
rolled back. The previous image/runtime file and backups permit deliberate recovery.

`ci-entry.sh`, `ci-deploy.sh`, Compose and Caddy changes require an operator to
install reviewed host configuration. They are intentionally not executable uploads
from CI. Application code commits deploy automatically without that step.

## Costs and retention

Checked 2026-12-11: DEV1-S EUR 0.008976/hour (~EUR 6.55/month), IPv4 roughly
EUR 3.65/month, 20 GB local disk roughly EUR 0.72/month: **about EUR 11/month
before VAT**, plus object-storage backups and email usage. This is an estimate,
not a billing cap. Terraform limits the instance choices and protects against
accidental destruction; it does not provision additional hosts under load.

Scaleway Transactional Email uses the Essential offer (300 monthly emails included)
and `no-reply@atlas.limosa.io`. The mail key has only
`TransactionalEmailEmailApiCreate` on the Atlas project. The app caps mail at 300 send attempts per UTC month using `MAIL_MONTHLY_LIMIT`;
failed attempts count too. Raising the cap may incur usage charges.

Container logs are capped. CI retains only the current and previous Atlas image;
pre-deploy backups expire after seven days and old hashed frontend assets after
30 days. Deployment refuses to start below 2.5 GB free disk. Monitor disk space
because user cloud projects and model versions are not automatically deleted.

Sources: [compute pricing](https://www.scaleway.com/en/pricing/virtual-instances/),
[local disk pricing](https://www.scaleway.com/en/blog/a-transparent-update-on-scaleway-pricing/).

## Operator files and recovery

Terraform state, tfvars and `deploy/scaleway/operator/` are local, private and
ignored by Git. The operator folder contains deployment credentials and bootstrap
host keys; never upload it as an artifact. Preserve these files and the production
environment in secure storage. SSH known-host entries are derived from the host
key installed at provisioning, not trusted from an unauthenticated key scan.

See the [Scaleway runbook](../deploy/scaleway/README.md) for SQLite restore and
schema-aware rollback. The backup encryption identity must be retained separately
from the VM so a lost host can be recovered.

## Daily backups

`atlas-backup.timer` runs daily around 03:15 UTC. It takes an online SQLite backup,
packages it with runtime configuration, encrypts it with age, then uploads it to
a private Scaleway bucket. The host has only object-write permission; the age
recovery identity is stored off-host in the ignored operator folder. Object
lifecycle expires daily backups after seven days. The bucket has no public ACL,
and Terraform refuses destructive replacement.

To restore, use an operator credential to download the selected `.tar.gz.age`,
decrypt with `age -d -i deploy/scaleway/operator/backup.agekey`, and follow the
SQLite restore procedure. Daily backups allow up to 24 hours of lost cloud writes.
Copy the recovery identity into your password manager or another secure off-host
location; it is required to decrypt backups.

## Verified deployment

The first release completed through GitHub Actions on 2026-12-11. HTTPS health,
Google/Microsoft/GitHub authorization redirects and MCP OAuth discovery were
checked live. The first daily encrypted backup was downloaded, decrypted and
passed SQLite integrity/foreign-key checks, with migration version 3 and matching
runtime configuration. Real provider account sign-in and inbox delivery remain
interactive acceptance checks.
