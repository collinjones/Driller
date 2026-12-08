#!/bin/sh
# The dev server over https on the network, so another computer's browser treats the page as secure and lets the
# tuner have the microphone (browsers hide it on plain http, except on localhost). The certificate is self-signed,
# made once into .cert/: each browser warns the first time; accept it to go on.
set -e
cd "$(dirname "$0")/.."
mkdir -p .cert
if [ ! -f .cert/key.pem ]; then
  IPS=$(ifconfig | awk '/inet /{print "IP:"$2}' | paste -sd, -)
  openssl req -x509 -newkey rsa:2048 -nodes -days 825 -keyout .cert/key.pem -out .cert/cert.pem \
    -subj "/CN=Driller dev" -addext "subjectAltName=DNS:localhost,$IPS" 2>/dev/null
fi
DEV_HTTPS=1 exec npx vite --port 8765 --host
