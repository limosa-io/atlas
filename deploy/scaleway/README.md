# Single-instance Scaleway deployment

Production is deployed at https://atlas.limosa.io. See
[production operations](../../docs/operations.md) for the active GitHub pipeline
and security/cost controls. The sections below also document operator procedures.

## Choice and cost

Start with **DEV1-S, x86-64, 2 vCPU / 2 GB RAM**, Ubuntu 24.04 LTS,
20 GB SSD, one public IPv4. Prefer Amsterdam for nearby users if capacity is
available; Paris is a fallback. Check capacity and the actual disk offer before
ordering. No managed database, load balancer, Kubernetes, Redis or paid CDN.

Budget at 730 hours/month, checked 2026-12-11, excluding VAT:

| Item | Monthly estimate |
| --- | ---: |
| DEV1-S (€0.00898/hour) | €6.56 |
| IPv4 (€0.005/hour) | €3.65 |
| 20 GB local SSD (€0.000049/GB/hour), if available | €0.72 |
| Total with that disk | **€10.93** |

Budget **€11–13/month** for the host depending on the selected disk. Domain,
mail and off-host backup storage are additional. Block Storage is a different
SKU: verify its quote rather than applying the local SSD rate. These are price
estimates, not a capacity reservation or a performance guarantee.

Sources: [compute](https://www.scaleway.com/en/pricing/virtual-instances/),
[IPv4](https://www.scaleway.com/en/pricing/network/),
[local SSD pricing](https://www.scaleway.com/en/blog/a-transparent-update-on-scaleway-pricing/).
STARDUST1-S is cheaper but its 1 GB RAM / 1 vCPU gives less headroom for MCP
processing; it is not the recommended starting point for this app.

Keep **SQLite with WAL**. The browser does editing, layout and local persistence;
the backend handles opt-in cloud snapshots, authentication and MCP. SQLite avoids
another process and database network round trips. It remains a current, maintained
database, not a legacy compromise. PostgreSQL is the migration target if sustained
concurrent writes, multiple application servers or HA become requirements. A
SQLite fork/distributed service would add integration work without solving a
current requirement. See [SQLite's deployment guidance](https://www.sqlite.org/whentouse.html).

## Architecture and performance

Internet → Caddy (TLS, gzip/zstd, immutable build assets) → one Node process
(frontend files, API, OAuth, MCP) → SQLite on the host's persistent disk.
Local editing remains login-free. The app port is not published. Only Caddy and
the app should join this Compose network: the app trusts exactly one proxy hop.
Caddy overwrites untrusted forwarded headers by default; do not add another proxy
or expose port 3001 without reviewing that boundary. See
[Caddy proxy documentation](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy).

Build on a workstation/CI, not the small production VM. Node heap is capped at
384 MB; app container at 1400 MB, Caddy at 128 MB, leaving host headroom.
Worker and native allocations also consume RAM. Large concurrent MCP models may
still exceed this budget; do not describe the instance as load-tested. Keep SQLite
durability defaults. No database-on-NFS, multi-replica app or unsafe fsync tuning.
Monitor RSS, CPU, disk free space, save latency, errors and backup age. Revisit
sizing if memory approaches the limit or cloud writes interfere with requests.
Version snapshots currently accumulate without automatic retention.

## Later deployment (manual; do not run until deployment is authorized)

1. Provision the above host with an SSH key. Allow TCP 80/443 and UDP 443;
   restrict SSH to administrator IPs using the Scaleway security group. No public
   database or backend ports. Install Docker Engine and Compose v2 from official
   packages and enable security updates. Point the domain A record at the host;
   publish AAAA only if IPv6 actually works.
2. From the reviewed checkout on an x86-64 build machine, build an immutable
   release tag. Preserve the previous image for rollback. For example:

   ```sh
   docker build --platform linux/amd64 -t atlas:release-YYYYMMDD-1 .
   docker save -o /tmp/atlas-release.tar atlas:release-YYYYMMDD-1
   # Transfer the archive and deploy/scaleway files to /opt/atlas on the host.
   ```

3. On the host, load the image with `docker load -i atlas-release.tar`. Keep the
   repository layout under `/opt/atlas` (including `deploy/scaleway`). Create
   `/opt/atlas/.env.production` from the root example, permissions 0600. Set the
   exact HTTPS `PUBLIC_URL`, a random `SESSION_SECRET` (e.g. `openssl rand -hex 32`),
   and `ATLAS_IMAGE=atlas:release-YYYYMMDD-1`. Add login/mail credentials only if
   enabling cloud accounts. Create the backup mount:

   ```sh
   sudo install -d -o 1000 -g 1000 -m 0700 /var/backups/atlas
   ```

4. From `/opt/atlas`, validate without displaying secrets, then start:

   ```sh
   docker compose --env-file .env.production -f deploy/scaleway/compose.yaml config --quiet
   docker compose --env-file .env.production -f deploy/scaleway/compose.yaml up -d --wait
   ```

   The image contains migrations; startup applies them before listening. Caddy
   obtains/renews certificates and persists them. Do not use `down -v` because it
   deletes persistent data. A health check reports readiness; Docker does not
   automatically restart a merely unhealthy process, so alert on that state.

5. Verify HTTPS `/api/health`, local editing/import/export, one cloud save and
   reload, provider callbacks, and MCP authorization. Confirm gzip/zstd and cache
   headers on a real hashed JS asset. Measure representative page-load and cloud
   save latency from a client near the target users before claiming production
   performance. No provider, DNS or TLS checks have been done by preparation.

## Backups, restore and rollback

Use the existing online SQLite backup API, never copy the live main file alone.
From `/opt/atlas`, the following host command creates a timestamped backup:

```sh
docker compose --env-file .env.production -f deploy/scaleway/compose.yaml exec -T app node dist/server/scripts/backup.js "/backups/atlas-$(date -u +%Y%m%dT%H%M%SZ).sqlite"
```

Schedule this daily and before upgrades. Retain at least seven daily generations;
copy completed backups off-host using encrypted storage and restricted credentials.
Scheduling/off-host credentials are deliberately not installed by preparation.
Daily backups imply up to 24 hours of lost cloud writes. Host-local backups alone
do not protect against host/disk loss; browser-only models are not server backups.

For recovery, stop public traffic and the app. Preserve the current data volume,
including WAL/SHM. With the app stopped, run the compiled restore script through
`docker compose ... run --rm --no-deps app node dist/server/scripts/restore.js
/backups/CHOSEN.sqlite /data/restored.sqlite`. It refuses an existing destination
and checks integrity/foreign keys. Change the Compose `DATABASE_PATH` override
to `/data/restored.sqlite`, restart, check health and a known cloud project, then
restore traffic. Keep the old data until recovery is confirmed.

Before upgrading, back up and record the current image tag. Roll back to that tag
only if its code supports the new schema; otherwise restore the pre-upgrade backup
into a fresh path with the old image, accepting loss of intervening cloud writes.
There is no automatic downgrade migration and no high availability on one VM.

## Production domain and repeatable scripts

The planned production origin is **https://atlas.limosa.io**. This is recorded in
`.env.production.example` and the scripts; no DNS record has been changed.

### Provisioning

Install Terraform >=1.6 and <2.0. In `deploy/scaleway/terraform`, copy
`terraform.tfvars.example` to `terraform.tfvars` and supply the project UUID,
your public SSH key and administrator IPv4 CIDR. Export `SCW_ACCESS_KEY` and
`SCW_SECRET_KEY` using your normal credential mechanism; never put secrets in
Terraform source. Choose the zone explicitly after checking stock. The initial
image is Ubuntu 24.04 (`ubuntu_noble`); subsequent image-label updates are ignored
to avoid recreating an existing server.

```sh
./deploy/scaleway/infra.sh plan
# Inspect the saved plan. Only after deployment authorization:
./deploy/scaleway/infra.sh apply
```

Terraform tracks the VM, persistent IPv4 and firewall in its state. Keep and back
up that state securely, retain the provider lock file, and run from one operator
at a time (local state is not a shared remote lock). Reuse the same state on every
run. Import existing resources before adopting them; names are not identity.
Do not discard state and reapply: that creates duplicate billable resources.
VM/IP destruction is protected; changing VM/disk types may require a deliberate
migration rather than an automatic replacement. Root disk deletion on termination
is disabled as an additional safeguard, not a backup strategy.

DNS management defaults off. If Scaleway is authoritative for `limosa.io`, set
`manage_dns=true` to manage only the `atlas` A record; import any existing record
first. Otherwise create/update that record at the authoritative DNS provider using
Terraform's `ipv4` output. This does not move nameservers or touch mail records.
Verify the SSH host key through a trusted channel and add it to `known_hosts`.
Do not bypass host-key checking. The provisioner installs Docker/Compose through
Ubuntu packages via cloud-init; deployment waits for cloud-init completion.

### Release deployment

Build a unique image tag locally with `docker build --platform linux/amd64` as
above. Do not reuse a release tag for different contents. Then:

```sh
./deploy/scaleway/deploy.sh --apply root@INSTANCE_IP atlas:release-YYYYMMDD-1 standard
# For a deliberately selected 1 GB STARDUST1-S, use small instead of standard.
```

The script requires `--apply`; without it, it prints usage and makes no connection.
It transfers the local image without a registry, serializes host updates with
`flock`, and uses the fixed Compose project `atlas`. Volumes survive every run.
First deployment creates a random session secret once in a root-only environment
file unless `--env-file PATH` supplies the complete configuration. Later deployments
preserve it and any operator-supplied mail/OAuth settings unless that option is
explicitly supplied again. See [production setup](../../docs/production-setup.md).
The script records an image/config/environment checksum only after health checks;
an unchanged release reconciles service state without loading/restarting the app.
Changed releases require an online backup of the running previous app, preserve
`previous-runtime.env`, then update Compose and reload Caddy. Failures stop the
script; they do not erase data or automatically downgrade a migrated database.
The scripts retain images and pre-deploy backups; monitor disk and prune old ones
after confirming off-host copies and retaining a usable rollback image.

Automated releases use both `.env.production` and `runtime.env`. For all manual
Compose backup/restore commands above, add `--env-file runtime.env` after
`--env-file .env.production`. The scripts do not install daily/off-host backups;
complete that operational step before treating cloud storage as production-ready.

### Cheaper VM option

**STARDUST1-S: 1 vCPU, 1 GB RAM, 100 Mbps**. At 730 hours/month:
€0.44 compute + €3.65 IPv4 + €0.36 for 10 GB local SSD = **about €4.45/month
before VAT**, subject to local SSD support, current availability and pricing.
This saves about €6.12/month versus DEV1-S using the same disk/IP assumptions.
An IPv6-only host saves the IPv4 charge but would exclude IPv4-only clients and
some integrations, so this deployment keeps IPv4.

Select `instance_type="STARDUST1-S"` in Terraform and `small` in the release
command. Small mode caps the app at 640 MB and Node heap at 192 MB, with Caddy
at 128 MB. It is intended for light traffic; heavy concurrent MCP imports/layout
may hit memory limits, and that workload has not been validated on 1 GB hardware.
Builds stay off-host. DEV1-S remains the default; no more expensive fallback is
provisioned automatically if Stardust is out of stock. Do not combine Stardust
with the standard memory profile.
