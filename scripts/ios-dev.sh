#!/bin/sh
# The iPad app, loading the dev server on this Mac: edits reload on the iPad as they do in Chrome.
# Start the server for the network first (npm run dev:lan), then run this; Xcode opens: pick your iPad, press Run.
set -e
cd "$(dirname "$0")/.."
ip=$(ipconfig getifaddr en0 || ipconfig getifaddr en1 || true)
if [ -z "$ip" ]; then echo "No network address found: is the Mac on Wi-Fi?"; exit 1; fi
echo "The iPad app will load http://$ip:8765 (the iPad must be on the same Wi-Fi)"
CAP_DEV_URL="http://$ip:8765" npx cap sync ios
npx cap open ios
