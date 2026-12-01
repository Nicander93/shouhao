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
node_images=(
  "${SHOUHAO_NODE_IMAGE:-node:24-bookworm-slim}"
  # 上一次成功部署使用的官方 Node 镜像，可复用生产机已有的构建缓存。
  "node:24-bookworm-slim@sha256:d6aa754f16b3197301076f047b5def2f02ea1dbbc2ca920407d46d7ec7f87b20"
  "public.ecr.aws/docker/library/node:24-bookworm-slim"
)
image_built=false
for node_image in "${node_images[@]}"; do
  printf 'Building Shouhao with %s\n' "$node_image"
  if SHOUHAO_NODE_IMAGE="$node_image" timeout --kill-after=10s 210s "${compose[@]}" build shouhao; then
    image_built=true
    break
  fi
done
if [[ "$image_built" != true ]]; then
  printf '%s\n' 'No Node base image could be built. The running container was not changed.' >&2
  exit 1
fi
"${compose[@]}" up -d --no-build --pull never --wait --wait-timeout 90
docker network connect shouhao_net nginx >/dev/null 2>&1 || true
docker exec nginx nginx -s reload
