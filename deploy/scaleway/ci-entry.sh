#!/usr/bin/env bash
set -euo pipefail
# Installed root-owned, and forced by the only authorized CI key.
[[ "${SSH_ORIGINAL_COMMAND:-}" =~ ^[0-9a-f]{40}$ ]] || { echo 'Only a release commit SHA is accepted.' >&2; exit 2; }
exec sudo -n /usr/local/sbin/atlas-ci-deploy "$SSH_ORIGINAL_COMMAND"
