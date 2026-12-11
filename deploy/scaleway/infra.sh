#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/terraform"
case "${1:-plan}" in
  plan)
    terraform init -input=false
    terraform plan -out=atlas.tfplan
    ;;
  apply)
    test -f atlas.tfplan || { echo 'Run infra.sh plan and review it first.' >&2; exit 1; }
    terraform apply atlas.tfplan
    ;;
  *) echo 'Usage: infra.sh [plan|apply]' >&2; exit 2 ;;
esac
