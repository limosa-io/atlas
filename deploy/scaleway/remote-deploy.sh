#!/usr/bin/env bash
set -euo pipefail
umask 077
stage=${1:?Missing staging directory}
[[ "$stage" =~ ^/tmp/atlas-deploy\.[a-zA-Z0-9]+$ ]] || exit 2
trap 'rm -rf "$stage"' EXIT
[[ $(id -u) == 0 ]] || { echo 'Run as root.' >&2; exit 1; }
exec 9>/run/atlas-deploy.lock
flock -n 9 || { echo 'Another deployment is running.' >&2; exit 1; }
cloud-init status --wait >/dev/null
systemctl is-active --quiet docker
docker compose version >/dev/null
install -d -m 0700 /opt/atlas
install -d -m 0755 /opt/atlas/deploy/scaleway
install -d -o 1000 -g 1000 -m 0700 /var/backups/atlas
cd /opt/atlas
if [[ ! -f .env.production && ! -f "$stage/production.env" ]]; then
  printf 'NODE_ENV=production\nPUBLIC_URL=https://atlas.limosa.io\nSESSION_SECRET=%s\n' "$(openssl rand -hex 32)" > .env.production
fi
# Explicit --env-file replaces the complete runtime configuration after backup.
# Otherwise the existing host configuration remains the source of truth.
candidate=.env.production
if [[ -f "$stage/production.env" ]]; then candidate="$stage/production.env"; fi
grep -qx 'PUBLIC_URL=https://atlas.limosa.io' "$candidate" || {
  echo 'Set PUBLIC_URL=https://atlas.limosa.io in /opt/atlas/.env.production first.' >&2; exit 1;
}
chmod 0600 "$candidate"
image=$(cat "$stage/image-ref")
profile=$(cat "$stage/profile")
case "$profile" in
  standard) heap=384; memory=1400m; workers=2; queue=2; body=25000000; cpus=2 ;;
  small) heap=192; memory=640m; workers=1; queue=0; body=8000000; cpus=1 ;;
  *) exit 2 ;;
esac
printf 'ATLAS_IMAGE=%s\nAPP_HEAP_MB=%s\nAPP_MEMORY=%s\nMODEL_WORKERS=%s\nMODEL_QUEUE_LIMIT=%s\nAPP_BODY_LIMIT=%s\nCADDY_CPUS=%s\n' "$image" "$heap" "$memory" "$workers" "$queue" "$body" "$cpus" > "$stage/runtime.env"
compose=(docker compose --env-file .env.production --env-file runtime.env -f deploy/scaleway/compose.yaml)
# Including operator-managed environment ensures credential/config edits are applied.
desired=$(cat "$stage/image-id" "$stage/compose.yaml" "$stage/Caddyfile" "$stage/runtime.env" "$candidate" | sha256sum | cut -d' ' -f1)
if [[ -f release.sha256 && "$(cat release.sha256)" == "$desired" ]] &&
   [[ -d public/assets ]] &&
   cmp -s "$candidate" .env.production &&
   cmp -s "$stage/compose.yaml" deploy/scaleway/compose.yaml &&
   cmp -s "$stage/Caddyfile" deploy/scaleway/Caddyfile &&
   cmp -s "$stage/runtime.env" runtime.env; then
  "${compose[@]}" up -d --wait --wait-timeout 120
  curl --fail --silent --show-error https://atlas.limosa.io/api/health >/dev/null
  echo 'Release unchanged; services healthy.'
  exit 0
fi
if [[ -f runtime.env && -f deploy/scaleway/compose.yaml ]]; then
  current=$("${compose[@]}" ps -q app)
  if [[ -z "$current" ]]; then
    echo 'Existing release is stopped; start it and take a backup before updating.' >&2; exit 1
  fi
  "${compose[@]}" exec -T app node dist/server/scripts/backup.js "/backups/pre-deploy-$(date -u +%Y%m%dT%H%M%SZ).sqlite"
  install -m 0600 runtime.env previous-runtime.env
fi
if [[ -f "$stage/production.env" ]]; then
  if [[ -f .env.production ]]; then install -m 0600 .env.production previous-production.env; fi
  install -m 0600 "$stage/production.env" .env.production.next
  mv .env.production.next .env.production
fi
docker load -i "$stage/image.tar" >/dev/null
[[ $(docker image inspect "$image" --format '{{.Id}}') == "$(cat "$stage/image-id")" ]] || exit 1
# Retain prior hashed assets so already-open editors can lazy-load after an update.
install -d -m 0755 public/assets
cp -a "$stage/assets/." public/assets/
chmod -R a+rX public
install -m 0644 "$stage/compose.yaml" deploy/scaleway/compose.yaml
cat "$stage/Caddyfile" > deploy/scaleway/Caddyfile
chmod 0644 deploy/scaleway/Caddyfile
install -m 0600 "$stage/runtime.env" runtime.env
"${compose[@]}" config --quiet
"${compose[@]}" up -d --wait --wait-timeout 120
"${compose[@]}" exec -T caddy caddy reload --config /etc/caddy/Caddyfile
curl --retry 12 --retry-delay 5 --retry-all-errors --fail --silent --show-error https://atlas.limosa.io/api/health >/dev/null
printf '%s\n' "$desired" > release.sha256
echo 'Atlas release healthy at https://atlas.limosa.io'
