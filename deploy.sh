#!/usr/bin/env bash
# Usage: ./deploy.sh [staging|prod]
set -euo pipefail

ENV=${1:-prod}

case "$ENV" in
  staging)
    export CONTAINER_NAME=astrodash-staging
    export HOST_PORT=3001
    export NODE_ENV=staging
    export ENABLE_DEBUG=true
    export DATA_DIR=./backend/data/staging
    export MONITORED_FORECASTS=false
    ;;
  prod)
    export CONTAINER_NAME=astrodash-prod
    export HOST_PORT=3002
    export NODE_ENV=production
    export ENABLE_DEBUG=false
    export DATA_DIR=./backend/data/production
    ;;
  *)
    echo "Usage: $0 [staging|prod]"
    exit 1
    ;;
esac

mkdir -p "$DATA_DIR"
git pull origin main
docker compose up -d --build
echo "Deployed $ENV on port ${HOST_PORT}"
