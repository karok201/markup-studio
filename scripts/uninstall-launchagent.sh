#!/usr/bin/env bash
set -euo pipefail

LABEL="local.markup-studio"
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"

launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$PLIST"

cd "$PROJECT_DIR"
docker compose down 2>/dev/null || true

echo "removed $LABEL and stopped the compose stack"
