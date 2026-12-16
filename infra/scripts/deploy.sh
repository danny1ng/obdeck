#!/usr/bin/env bash
# Builds the images and releases them to the local cluster.
set -euo pipefail
cd "$(dirname "$0")/../.."

declare -A tags
for component in api web; do
  id="$(docker build --quiet --file "apps/$component/Dockerfile" --tag "obdeck-$component:latest" .)"
  # The tag follows the content: an unchanged image does not restart anything.
  tags[$component]="${id:7:12}"
  docker tag "obdeck-$component:latest" "obdeck-$component:${tags[$component]}"
done
k3d image import --cluster obdeck "obdeck-api:${tags[api]}" "obdeck-web:${tags[web]}"

helm upgrade obdeck infra/charts/obdeck \
  --install --kube-context k3d-obdeck --namespace obdeck \
  --values infra/charts/obdeck/values-local.yaml \
  --set "api.tag=${tags[api]}" --set "web.tag=${tags[web]}" \
  --rollback-on-failure --timeout 5m

echo 'OBDeck runs at http://obdeck.localhost:8080'
