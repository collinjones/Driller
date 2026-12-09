#!/bin/sh
# The dev server over https on the network, so another computer's browser treats the page as secure and lets the
# tuner have the microphone (browsers hide it on plain http, except on localhost). The certificate is self-signed,
# made once into .cert/: each browser warns the first time; accept it to go on.
set -e
cd "$(dirname "$0")/.."
mkdir -p .cert
# made again when this Mac is on a network the certificate doesn't name (a new Wi-Fi gives a new address)
IPS=$(ifconfig | awk '/inet /{print $2}')
missing=""
if [ -f .cert/cert.pem ]; then
  NAMES=$(openssl x509 -in .cert/cert.pem -noout -text 2>/dev/null | grep -A1 'Subject Alternative Name' | tail -1)
  for ip in $IPS; do case "$NAMES" in *"IP Address:$ip"*) ;; *) missing="$missing $ip" ;; esac; done
fi
if [ ! -f .cert/key.pem ] || [ ! -f .cert/cert.pem ] || [ -n "$missing" ]; then
  [ -n "$missing" ] && echo "New network address:$missing: making the certificate again (each browser warns once more)"
  SAN=$(echo "$IPS" | sed 's/^/IP:/' | paste -sd, -)
  openssl req -x509 -newkey rsa:2048 -nodes -days 825 -keyout .cert/key.pem -out .cert/cert.pem \
    -subj "/CN=Driller dev" -addext "subjectAltName=DNS:localhost,$SAN" 2>/dev/null
fi
DEV_HTTPS=1 exec npx vite --port 8765 --host
