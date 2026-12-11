#!/usr/bin/env bash
# Transfers a locally built release. Never provisions cloud resources.
set -euo pipefail
if [[ ( $# != 4 && $# != 6 ) || "$1" != --apply ]]; then
  echo 'Usage: deploy.sh --apply root@IP IMAGE [standard|small] [--env-file PATH]'
  echo 'Requires an existing local image, provisioned host and working atlas.limosa.io DNS.'
  exit 2
fi
host=$2 image=$3 profile=$4
[[ "$host" =~ ^root@[a-zA-Z0-9.-]+$ ]] || { echo 'Expected root@IP or root@hostname' >&2; exit 2; }
[[ "$image" =~ ^[a-zA-Z0-9][a-zA-Z0-9._:/-]+$ ]] || exit 2
[[ "$profile" == standard || "$profile" == small ]] || exit 2
env_file=
if [[ $# == 6 ]]; then
  [[ "$5" == --env-file ]] || exit 2
  env_file=$(realpath "$6")
  # Requires npm ci on the build machine; never source the credentials as shell code.
  "$(dirname "$0")/../../node_modules/.bin/tsx" "$(dirname "$0")/../../scripts/check-env.ts" "$env_file"
fi
cd "$(dirname "$0")"
bundle=$(mktemp -d)
container=
cleanup() {
  if [[ -n "$container" ]]; then docker rm -v "$container" >/dev/null; fi
  rm -rf "$bundle"
}
trap cleanup EXIT
umask 077
if [[ -n "$env_file" ]]; then cp "$env_file" "$bundle/production.env"; fi
docker image inspect "$image" --format '{{.Id}}' > "$bundle/image-id"
docker save "$image" -o "$bundle/image.tar"
container=$(docker create "$image")
docker cp "$container:/app/dist/web/assets" "$bundle/assets"
docker rm -v "$container" >/dev/null
container=
printf '%s\n' "$image" > "$bundle/image-ref"
printf '%s\n' "$profile" > "$bundle/profile"
cp compose.yaml Caddyfile remote-deploy.sh "$bundle/"
# SSH host keys must already be verified; never silently accept an unknown host.
remote=$(ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$host" 'mktemp -d /tmp/atlas-deploy.XXXXXXXX')
[[ "$remote" =~ ^/tmp/atlas-deploy\.[a-zA-Z0-9]+$ ]] || exit 1
scp -r -q -o BatchMode=yes -o StrictHostKeyChecking=yes "$bundle/"* "$host:$remote/"
ssh -o BatchMode=yes -o StrictHostKeyChecking=yes "$host" "bash '$remote/remote-deploy.sh' '$remote'"
