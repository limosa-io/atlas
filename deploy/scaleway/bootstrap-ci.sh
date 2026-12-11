#!/usr/bin/env bash
# Run as root on the provisioned host with a private staging directory argument.
set -euo pipefail
stage=${1:?Missing staging directory}
[[ $(id -u) == 0 && "$stage" =~ ^/tmp/atlas-bootstrap\.[a-zA-Z0-9]+$ ]] || exit 2
umask 077
cloud-init status --wait >/dev/null
install -d -m 0700 /opt/atlas
install -d -m 0755 /opt/atlas/deploy/scaleway /opt/atlas/public/assets
install -d -o 1000 -g 1000 -m 0700 /var/backups/atlas
install -m 0600 "$stage/production.env" /opt/atlas/.env.production
install -m 0644 "$stage/compose.yaml" "$stage/Caddyfile" /opt/atlas/deploy/scaleway/
if [[ ! -f /opt/atlas/runtime.env ]]; then
  printf 'ATLAS_IMAGE=atlas:bootstrap\nAPP_HEAP_MB=384\nAPP_MEMORY=1400m\nMODEL_WORKERS=2\nMODEL_QUEUE_LIMIT=2\nAPP_BODY_LIMIT=25000000\nCADDY_CPUS=2\n' > /opt/atlas/runtime.env
fi
install -m 0755 "$stage/ci-entry.sh" /usr/local/sbin/atlas-ci-entry
install -m 0755 "$stage/ci-deploy.sh" /usr/local/sbin/atlas-ci-deploy
id atlas-deploy >/dev/null 2>&1 || useradd --create-home --shell /bin/bash atlas-deploy
# Root-owned account configuration cannot be changed through the deployment key.
chown root:root /home/atlas-deploy
chmod 0755 /home/atlas-deploy
install -d -o root -g root -m 0755 /home/atlas-deploy/.ssh
printf 'restrict,command="/usr/local/sbin/atlas-ci-entry" %s\n' "$(cat "$stage/ci_ed25519.pub")" > /home/atlas-deploy/.ssh/authorized_keys
chmod 0644 /home/atlas-deploy/.ssh/authorized_keys
printf 'atlas-deploy ALL=(root) NOPASSWD: /usr/local/sbin/atlas-ci-deploy *\n' > /etc/sudoers.d/atlas-deploy
chmod 0440 /etc/sudoers.d/atlas-deploy
visudo -cf /etc/sudoers.d/atlas-deploy
cat > /etc/ssh/sshd_config.d/00-atlas.conf <<'SSH'
Port 22
Port 2222
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
MaxAuthTries 3
Match LocalPort 2222
    AllowUsers atlas-deploy
    ForceCommand /usr/local/sbin/atlas-ci-entry
    DisableForwarding yes
    PermitTTY no
Match LocalPort 22
    AllowUsers root ubuntu
Match all
SSH
sshd -t
# Ubuntu socket activation must also listen on the new port.
systemctl daemon-reload
systemctl restart ssh.socket
systemctl restart ssh.service
rm -rf "$stage"
echo 'Atlas bootstrap installed; ready for the first pipeline release.'
