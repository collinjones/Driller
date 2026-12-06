#!/usr/bin/env bash
# Serve Toolshed on the local network. Usage: ./run.sh [port]
cd "$(dirname "$0")" || exit 1
PORT="${1:-8765}"
IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || echo '<your-ip>')"
[ -d node_modules ] || npm install
echo "Toolshed on your network: http://$IP:$PORT"
exec npx vite --host 0.0.0.0 --port "$PORT"
