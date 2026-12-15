#!/usr/bin/env bash
# Creates the local cluster and everything the application needs. Safe to repeat.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! k3d cluster list obdeck >/dev/null 2>&1; then
  # A state file of a deleted cluster would describe resources that no longer exist.
  rm -f terraform/local/terraform.tfstate*
  k3d cluster create --config k3d.yaml --wait
fi

terraform -chdir=terraform/local init -input=false >/dev/null
terraform -chdir=terraform/local apply -input=false -auto-approve

kubectl --context k3d-obdeck --namespace obdeck \
  wait --for=condition=Ready cluster/obdeck-db --timeout=5m
echo 'Cluster is ready. Next: pnpm k8s:deploy'
