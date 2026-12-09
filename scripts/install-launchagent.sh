#!/usr/bin/env bash
set -euo pipefail

LABEL="local.markup-studio"
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
STDOUT_LOG="$HOME/Library/Logs/markup-studio-docker.log"
STDERR_LOG="$HOME/Library/Logs/markup-studio-docker.err.log"
DOCKER_DIR="$(dirname "$(command -v docker)")"

mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"

# Stop the old bun-based agent before docker binds the port.
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
sleep 1

cd "$PROJECT_DIR"
chmod +x scripts/docker-up.sh

docker compose up -d --build

cat > "$PLIST" <<PLIST_EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/sh</string>
    <string>$PROJECT_DIR/scripts/docker-up.sh</string>
  </array>
  <key>WorkingDirectory</key>
  <string>$PROJECT_DIR</string>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>$DOCKER_DIR:/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin</string>
    <key>HOME</key>
    <string>$HOME</string>
  </dict>
  <key>RunAtLoad</key>
  <true/>
  <key>ThrottleInterval</key>
  <integer>10</integer>
  <key>StandardOutPath</key>
  <string>$STDOUT_LOG</string>
  <key>StandardErrorPath</key>
  <string>$STDERR_LOG</string>
</dict>
</plist>
PLIST_EOF

launchctl bootstrap "gui/$(id -u)" "$PLIST"
launchctl kickstart -k "gui/$(id -u)/$LABEL"

echo "installed $LABEL (docker compose)"
echo "url:  https://markup-studio.babichenko.local"
echo "mcp:  http://markup-studio.babichenko.local/mcp"
echo "logs: $STDOUT_LOG"
