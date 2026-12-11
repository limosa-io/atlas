#!/usr/bin/env bash
set -euo pipefail
umask 077
exec 9>/run/atlas-deploy.lock
flock -w 300 9
cd /opt/atlas
stamp=$(date -u +%Y%m%dT%H%M%SZ)
name="daily-$stamp.sqlite"
docker compose --env-file .env.production --env-file runtime.env -f deploy/scaleway/compose.yaml exec -T app node dist/server/scripts/backup.js "/backups/$name"
archive=$(mktemp /var/backups/atlas/encrypted.XXXXXXXX.age)
trap 'rm -f "$archive"' EXIT
# Include runtime secrets/configuration encrypted to an off-host recovery key.
tar -cz -C /var/backups/atlas "$name" -C /opt/atlas .env.production runtime.env deploy/scaleway/compose.yaml deploy/scaleway/Caddyfile |
  age -R /etc/atlas-backup.recipient -o "$archive"
python3 - "$archive" "$stamp" <<'PY'
import boto3,json,sys
from pathlib import Path
key=json.loads(Path('/etc/atlas-backup-key.json').read_text())
s3=boto3.client('s3',endpoint_url='https://s3.fr-par.scw.cloud',region_name='fr-par',
                aws_access_key_id=key['access_key'],aws_secret_access_key=key['secret_key'])
s3.upload_file(sys.argv[1], 'limosa-atlas-backups-ef4ceb30', 'daily/'+sys.argv[2]+'.tar.gz.age')
print('Encrypted off-host backup uploaded.')
PY
find /var/backups/atlas -name 'daily-*.sqlite' -mtime +7 -delete
printf '%s\n' "$stamp" > /opt/atlas/last-offhost-backup
