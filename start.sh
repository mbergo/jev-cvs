#!/usr/bin/env bash
# Starts the TypeSafe Guardrail Studio demo server.
#
#   ./start.sh            → serve on PORT (default 3100)
#   ./start.sh 3200       → serve on port 3200
#   ./start.sh --test     → serve, run the enforce-mode calibration, then stop
#   ./start.sh --test 3200
#
# Needs .env (see .env.example); the model API key is optional.
set -euo pipefail
cd "$(dirname "$0")"

MODE=""
for arg in "$@"; do
  case "$arg" in
    --test) MODE="test" ;;
    [0-9]*) PORT="$arg" ;;
    *) echo "start.sh: unknown argument '$arg'" >&2; exit 2 ;;
  esac
done

PORT="${PORT:-3100}"
GUARD_PORT="${GUARD_PORT:-9090}"
ROUNDS="${ROUNDS:-3}"

# Free a port: an older instance left running would just fail with EADDRINUSE.
free_port() {
  local port="$1"
  if pids=$(lsof -t -i :"$port" -sTCP:LISTEN 2>/dev/null) && [[ -n "$pids" ]]; then
    echo "start.sh: port $port busy (pid $pids) — stopping it"
    kill $pids 2>/dev/null || true
    for _ in $(seq 1 10); do
      lsof -t -i :"$port" -sTCP:LISTEN >/dev/null 2>&1 || break
      sleep 1
    done
    if lsof -t -i :"$port" -sTCP:LISTEN >/dev/null 2>&1; then
      echo "start.sh: port $port still busy, forcing" >&2
      kill -9 $(lsof -t -i :"$port" -sTCP:LISTEN) 2>/dev/null || true
      sleep 1
    fi
  fi
}
free_port "$PORT"
free_port "$GUARD_PORT"

[[ -f .env ]] || { echo "start.sh: .env not found — cp .env.example .env" >&2; exit 1; }
# The model API key is optional (MODEL_API_KEY, legacy TYPESAFE_API_KEY): only warn.
grep -Eq '^(MODEL_API_KEY|TYPESAFE_API_KEY)=".+"' .env ||
  echo "start.sh: no model API key in .env — requests go out without Authorization" >&2

# server.ts imports fixtures from evaluator.test.ts, which bun refuses to load
# outside its test runner — tsx is the supported entrypoint here.
run_server() { PORT="$PORT" GUARD_PORT="$GUARD_PORT" npx tsx server.ts; }

wait_for_api() {
  for _ in $(seq 1 40); do
    if curl -sf -m 5 "http://localhost:$PORT/api/typesafe-status" \
         | grep -q '"connected":true'; then return 0; fi
    sleep 1
  done
  echo "start.sh: server did not become ready on port $PORT" >&2
  return 1
}

if [[ "$MODE" == "test" ]]; then
  run_server > /tmp/jev-server.log 2>&1 &
  SERVER_PID=$!
  trap 'kill "$SERVER_PID" 2>/dev/null || true' EXIT
  wait_for_api || { tail -20 /tmp/jev-server.log; exit 1; }
  echo "server ready on http://localhost:$PORT — running $ROUNDS enforce rounds"
  PORT="$PORT" ROUNDS="$ROUNDS" npx tsx scripts/run-enforce-rounds.ts
  PORT="$PORT" npx tsx scripts/check-negatives.ts
  exit 0
fi

echo "TypeSafe Guardrail Studio → http://localhost:$PORT"
echo "Guard API              → http://localhost:$GUARD_PORT/v1/guard"
exec_server() { run_server; }
exec_server
