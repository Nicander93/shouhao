#!/usr/bin/env bash
set -euo pipefail
cd "${SHOUHAO_DEPLOY_DIR:-$(dirname "$0")}"
git fetch origin main
if [[ -n "${1:-}" && "$(git rev-parse origin/main)" != "$1" ]]; then
  printf '%s\n' 'A newer revision is on main. Skipping this deployment.'
  exit 0
fi
git reset --hard origin/main

compose=(docker compose -f compose.yaml -f compose.prod.yaml)
if [[ -n "${SHOUHAO_IMAGE:-}" ]]; then
  "${compose[@]}" up -d --no-build --pull never --wait --wait-timeout 90
else
  "${compose[@]}" up -d --build --wait --wait-timeout 90
fi
docker network connect shouhao_net nginx >/dev/null 2>&1 || true
docker exec nginx nginx -s reload
