#!/usr/bin/env bash
# Verifies the installed system from the outside and from inside the cluster.
set -euo pipefail
cd "$(dirname "$0")/../.."

kube=(kubectl --context k3d-obdeck --namespace obdeck)
image="$("${kube[@]}" get deployment obdeck-api -o jsonpath='{.spec.template.spec.containers[0].image}')"

# Exit code 0 if a pod with the given label value reaches the database. It keeps trying for
# a while, because the network policy learns the address of a new pod with a delay.
reaches_database() {
  local name="check-database-$1"
  local code="const { connect } = require('node:net');
    const attempt = () => connect(5432, 'obdeck-db-rw')
      .on('connect', () => process.exit(0)).on('error', () => setTimeout(attempt, 500));
    attempt(); setTimeout(() => process.exit(1), 15000);"
  "${kube[@]}" delete pod "$name" --ignore-not-found >/dev/null
  "${kube[@]}" create -f - >/dev/null <<YAML
apiVersion: v1
kind: Pod
metadata:
  name: $name
  labels:
    obdeck/database-access: '$1'
spec:
  restartPolicy: Never
  automountServiceAccountToken: false
  securityContext:
    runAsNonRoot: true
    seccompProfile: { type: RuntimeDefault }
  containers:
    - name: check
      image: $image
      command: [node, -e, "$(tr '\n' ' ' <<<"$code")"]
      securityContext:
        allowPrivilegeEscalation: false
        capabilities: { drop: [ALL] }
YAML
  local phase=''
  for _ in $(seq 60); do
    phase="$("${kube[@]}" get pod "$name" -o jsonpath='{.status.phase}')"
    [[ $phase == Succeeded || $phase == Failed ]] && break
    sleep 1
  done
  "${kube[@]}" delete pod "$name" --wait=false >/dev/null
  [[ $phase == Succeeded || $phase == Failed ]] || { echo "Pod $name did not finish"; exit 1; }
  [[ $phase == Succeeded ]]
}

echo '== Database access'
reaches_database true || { echo 'A permitted pod cannot reach the database'; exit 1; }
if reaches_database false; then
  echo 'A pod without permission reaches the database'
  exit 1
fi
echo 'Permitted pods only'

echo '== Cleanup task'
"${kube[@]}" delete job check-cleanup --ignore-not-found >/dev/null
"${kube[@]}" create job check-cleanup --from=cronjob/obdeck-cleanup >/dev/null
"${kube[@]}" wait --for=condition=Complete job/check-cleanup --timeout=2m >/dev/null
"${kube[@]}" logs job/check-cleanup
"${kube[@]}" delete job check-cleanup >/dev/null

echo '== Browser'
pnpm --filter @obdeck/web exec playwright test --config playwright.cluster.config.ts

echo '== Update under load'
node infra/scripts/rollout-check.mjs
