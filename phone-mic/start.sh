#!/bin/sh
# Makes a certificate once. Phones warn about it one time; put your own cert.pem and key.pem in /data to avoid that.
set -e
DATA_DIR="${DATA_DIR:-/data}"
if [ ! -s "$DATA_DIR/cert.pem" ] || [ ! -s "$DATA_DIR/key.pem" ]; then
  umask 077
  openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes -days 3650 \
    -subj "/CN=Nightingale phone microphone" -addext "subjectAltName=${CERT_NAMES:-DNS:localhost}" \
    -keyout "$DATA_DIR/key.pem" -out "$DATA_DIR/cert.pem" 2>/dev/null
fi
exec node server.js
