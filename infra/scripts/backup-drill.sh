#!/usr/bin/env bash
# Proves that backup and restore work: writes a canary row, takes a fresh base backup,
# restores it into a throwaway cluster, checks that the canary arrived and cleans up.
set -euo pipefail
cd "$(dirname "$0")/../.."

kube=(kubectl --context k3d-obdeck --namespace obdeck)
canary="drill-$(date +%s)"
drill_cluster="obdeck-drill"
backup_name="drill-$(date +%s)"

cleanup() {
  "${kube[@]}" delete backup "$backup_name" --ignore-not-found >/dev/null 2>&1 || true
  "${kube[@]}" delete cluster "$drill_cluster" --ignore-not-found >/dev/null 2>&1 || true
  "${kube[@]}" exec obdeck-db-1 -c postgres -- \
    psql -U postgres -d obdeck -c "delete from workshops where name = '$canary'" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo '== Canary row'
"${kube[@]}" exec obdeck-db-1 -c postgres -- \
  psql -U postgres -d obdeck -v ON_ERROR_STOP=1 -c \
  "insert into workshops (name) values ('$canary')" >/dev/null

echo '== Fresh base backup'
"${kube[@]}" apply -f - >/dev/null <<YAML
apiVersion: postgresql.cnpg.io/v1
kind: Backup
metadata:
  name: $backup_name
  namespace: obdeck
spec:
  cluster:
    name: obdeck-db
  method: barmanObjectStore
YAML

phase=''
for _ in $(seq 90); do
  phase="$("${kube[@]}" get backup "$backup_name" -o jsonpath='{.status.phase}' 2>/dev/null || true)"
  [[ $phase == completed || $phase == failed ]] && break
  sleep 2
done
[[ $phase == completed ]] || {
  echo "Backup finished as '${phase:-unknown}'"
  "${kube[@]}" get backup "$backup_name" -o jsonpath='{.status.error}{"\n"}' || true
  exit 1
}
backup_name_stored="$("${kube[@]}" get backup "$backup_name" -o jsonpath='{.status.backupName}')"
echo "Backup $backup_name_stored completed"

echo '== Restore into temporary cluster'
"${kube[@]}" apply -f - >/dev/null <<YAML
apiVersion: postgresql.cnpg.io/v1
kind: Cluster
metadata:
  name: $drill_cluster
  namespace: obdeck
spec:
  instances: 1
  imageName: ghcr.io/cloudnative-pg/postgresql:18
  storage:
    size: 1Gi
  bootstrap:
    recovery:
      source: obdeck-db
      database: obdeck
      owner: obdeck
  externalClusters:
    - name: obdeck-db
      barmanObjectStore:
        destinationPath: s3://obdeck-backups
        endpointURL: http://rustfs.backup.svc:9000
        s3Credentials:
          accessKeyId:
            name: obdeck-db-backup
            key: ACCESS_KEY_ID
          secretAccessKey:
            name: obdeck-db-backup
            key: ACCESS_SECRET_KEY
        serverName: obdeck-db
  resources:
    requests:
      cpu: 100m
      memory: 256Mi
    limits:
      memory: 512Mi
YAML

"${kube[@]}" wait --for=condition=Ready "cluster/$drill_cluster" --timeout=5m >/dev/null
echo 'Restored cluster is ready'
found="$("${kube[@]}" exec "${drill_cluster}-1" -c postgres -- \
  psql -U postgres -d obdeck -Atc "select count(*) from workshops where name = '$canary'")"
if [[ $found != 1 ]]; then
  echo "Canary row is missing after restore (found $found)"
  exit 1
fi
echo 'Canary row survived a restore from backup'
