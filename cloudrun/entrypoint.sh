#!/bin/sh
# Starts the Vertex adapter (shim, 127.0.0.1:8765) and then the app on $PORT.
#   MODE=ui  (default) Studio on $PORT (+ guard API on $GUARD_PORT)
#   MODE=api           guard API only, on $PORT (/v1/guard, /v1/health)
# The app<->shim bearer key is generated per container unless TYPESAFE_API_KEY/MODEL_API_KEY is given.
set -eu
KEY="${MODEL_API_KEY:-${TYPESAFE_API_KEY:-}}"
[ -n "$KEY" ] || KEY=$(python3 -c "import secrets; print(secrets.token_hex(32))")
export MODEL_API_KEY="$KEY"
umask 077
printf '%s' "$KEY" > "$JEV_SHIM_KEY_FILE"

case "${MODEL_API_BASE:-}" in
  http://127.0.0.1:8765*)
    cd /srv/shim
    /opt/venv/bin/uvicorn jev_shim:app --host 127.0.0.1 --port 8765 &
    i=0
    until python3 -c "import socket; socket.create_connection(('127.0.0.1', 8765), 1)" 2>/dev/null; do
      i=$((i + 1)); [ "$i" -ge 60 ] && { echo "shim did not start" >&2; exit 1; }; sleep 1
    done
    ;;
esac

cd /app
if [ "${MODE:-ui}" = "api" ]; then
  export GUARD_PORT="$PORT"
  exec npx tsx -e "import('./server/guardApi.ts').then(m => m.startGuardServer())"
fi
exec npx tsx server.ts
