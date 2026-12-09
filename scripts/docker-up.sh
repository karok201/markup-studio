#!/bin/sh
set -eu

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_DIR"

if ! docker info >/dev/null 2>&1; then
  if [ -d "/Applications/OrbStack.app" ]; then
    open -a OrbStack
  elif [ -d "/Applications/Docker.app" ]; then
    open -a Docker
  fi
fi

tries=0
while ! docker info >/dev/null 2>&1; do
  tries=$((tries + 1))
  if [ "$tries" -ge 90 ]; then
    echo "docker daemon did not start in 3 minutes" >&2
    exit 1
  fi
  sleep 2
done

docker compose up -d
