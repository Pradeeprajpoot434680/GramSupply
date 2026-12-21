#!/bin/bash
set -euo pipefail
: "${PERF_ORIGIN:?Set PERF_ORIGIN to the isolated fixture app.}"
: "${PERF_CONFIRM:?Set PERF_CONFIRM=fixture-only after validating the target.}"
export PERF_MODE="${1:-smoke}"
if command -v k6 >/dev/null; then
  exec k6 run --include-system-env-vars tests/performance/scenarios/local-read.js
fi
exec docker run --rm --network host \
  -e PERF_ORIGIN -e PERF_CONFIRM -e PERF_MODE -e PERF_FIXTURE_TOKEN \
  -v "$PWD/tests/performance/scenarios:/scenarios:ro" \
  grafana/k6:1.0.0 run --include-system-env-vars /scenarios/local-read.js
