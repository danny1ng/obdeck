#!/usr/bin/env bash
# Installs k3d, Helm and Terraform for Linux x86-64 into ~/.local/bin, after checking sums.
set -euo pipefail

K3D=v5.9.0
HELM=v4.3.3
TERRAFORM=1.17.3

target="${TOOLS_DIR:-$HOME/.local/bin}"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$target"
cd "$work"

# download <url> <file> <url of the checksums> <name in the checksums>
download() {
  curl -fsSL -o "$2" "$1"
  local expected
  expected="$(curl -fsSL "$3" | grep -F "$4" | head -n 1 | cut -d ' ' -f 1)"
  echo "$expected  $2" | sha256sum --check --quiet
}

releases="https://github.com/k3d-io/k3d/releases/download/$K3D"
download "$releases/k3d-linux-amd64" k3d "$releases/checksums.txt" k3d-linux-amd64

archive="helm-$HELM-linux-amd64.tar.gz"
download "https://get.helm.sh/$archive" "$archive" "https://get.helm.sh/$archive.sha256sum" "$archive"
tar -xzf "$archive" --strip-components 1 linux-amd64/helm

releases="https://releases.hashicorp.com/terraform/$TERRAFORM"
archive="terraform_${TERRAFORM}_linux_amd64.zip"
download "$releases/$archive" "$archive" "$releases/terraform_${TERRAFORM}_SHA256SUMS" "$archive"
unzip -q "$archive" terraform 2>/dev/null ||
  python3 -c 'import sys, zipfile; zipfile.ZipFile(sys.argv[1]).extract("terraform")' "$archive"

install -m 755 k3d helm terraform "$target"
echo "Installed k3d $K3D, Helm $HELM and Terraform $TERRAFORM in $target"
