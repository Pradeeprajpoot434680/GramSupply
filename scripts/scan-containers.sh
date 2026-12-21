#!/usr/bin/env bash
set -euo pipefail
command -v trivy >/dev/null || { printf '%s\n' 'Install an approved Trivy release on PATH first.' >&2; exit 1; }
mkdir -p .artifacts/container-scans
mapfile -t images < <(awk '$1=="image:" {print $2}' compose.yaml compose.monitoring.yaml | sort -u)
result=0
for image in "${images[@]}"; do
  report="${image//\//_}"
  report="${report//:/_}"
  if ! trivy image --scanners vuln --severity HIGH,CRITICAL --exit-code 1 --format json --output ".artifacts/container-scans/$report.json" "$image"; then
    result=1
  fi
done
exit "$result"
