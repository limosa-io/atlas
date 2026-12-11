#!/usr/bin/env bash
set -euo pipefail
umask 077
[[ $# == 1 && "$1" =~ ^[0-9a-f]{40}$ && $(id -u) == 0 ]] || exit 2
revision=$1
image="atlas:$revision"
exec 9>/run/atlas-deploy.lock
flock -w 300 9
cd /opt/atlas
compose=(docker compose --env-file .env.production --env-file runtime.env -f deploy/scaleway/compose.yaml)
[[ $(df --output=avail -B1 /opt/atlas | tail -1) -gt 2500000000 ]] || { echo 'Insufficient free disk for a safe release.' >&2; exit 1; }
stage=$(mktemp -d /opt/atlas/release.XXXXXXXX)
container=
cleanup() {
  if [[ -n "$container" ]]; then docker rm -v "$container" >/dev/null; fi
  rm -rf "$stage"
}
trap cleanup EXIT
# Limit archive size and validate the only image tag before touching Docker.
head -c 1500000000 > "$stage/image.tar.gz"
python3 - "$stage/image.tar.gz" "$image" <<'PY'
import json,sys,tarfile
with tarfile.open(sys.argv[1], 'r:gz') as archive:
    manifest=json.load(archive.extractfile('manifest.json'))
    if len(manifest)!=1 or manifest[0].get('RepoTags')!=[sys.argv[2]]:
        raise SystemExit('Archive must contain only the requested Atlas release.')
PY
if docker volume inspect atlas_atlas-data >/dev/null 2>&1; then
  [[ -n $("${compose[@]}" ps -q app) ]] || { echo 'Existing app is stopped; restore service and back up before updating.' >&2; exit 1; }
  "${compose[@]}" exec -T app node dist/server/scripts/backup.js "/backups/pre-deploy-$(date -u +%Y%m%dT%H%M%SZ).sqlite"
fi
docker load -i "$stage/image.tar.gz" >/dev/null
[[ $(docker image inspect "$image" --format '{{index .Config.Labels "org.opencontainers.image.revision"}}') == "$revision" ]] || exit 1
container=$(docker create "$image")
docker cp "$container:/app/dist/web/assets" "$stage/assets"
docker rm -v "$container" >/dev/null
container=
# Do not install symlinks or special files from an image into the host web root.
if find "$stage/assets" ! -type d ! -type f -print -quit | grep -q .; then exit 1; fi
cp -a "$stage/assets/." public/assets/
chmod -R a+rX public/assets
install -m 0600 runtime.env previous-runtime.env
sed "s|^ATLAS_IMAGE=.*|ATLAS_IMAGE=$image|" runtime.env > "$stage/runtime.env"
install -m 0600 "$stage/runtime.env" runtime.env
"${compose[@]}" config --quiet
"${compose[@]}" up -d --wait --wait-timeout 120
curl --retry 6 --retry-delay 5 --retry-all-errors --fail --silent --show-error https://atlas.limosa.io/api/health >/dev/null
printf '%s\n' "$revision" > deployed-revision
# Retain the running and immediately previous Atlas images. Never global prune.
previous=$(sed -n 's/^ATLAS_IMAGE=//p' previous-runtime.env)
while read -r candidate; do
  if [[ "$candidate" != "$image" && "$candidate" != "$previous" ]]; then docker image rm "$candidate" >/dev/null || true; fi
done < <(docker image ls atlas --format '{{.Repository}}:{{.Tag}}')
find /var/backups/atlas -name 'pre-deploy-*.sqlite' -mtime +7 -delete
find public/assets -type f -mtime +30 -delete
echo "Atlas release $revision healthy."
