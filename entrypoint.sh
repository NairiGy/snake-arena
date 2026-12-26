#!/usr/bin/env bash
set -euo pipefail

export PORT="${PORT:-10000}"
export DATA_DIR="${DATA_DIR:-/app/data}"
export AI_SERVICE_URL="${AI_SERVICE_URL:-http://127.0.0.1:8000}"
export GAME_SERVER_WS_URL="${GAME_SERVER_WS_URL:-ws://127.0.0.1:${PORT}/ws}"

ai_pid=
game_pid=
cleanup() {
  for pid in "$game_pid" "$ai_pid"; do
    [[ -z "$pid" ]] || kill -TERM "$pid" 2>/dev/null || true
  done
  for pid in "$game_pid" "$ai_pid"; do
    [[ -z "$pid" ]] || wait "$pid" 2>/dev/null || true
  done
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

python -m uvicorn main:app --app-dir /app/ai-service --host 127.0.0.1 --port 8000 &
ai_pid=$!

deadline=$((SECONDS + 15))
until (exec 3<>/dev/tcp/127.0.0.1/8000) 2>/dev/null; do
  if ! kill -0 "$ai_pid" 2>/dev/null || (( SECONDS >= deadline )); then
    printf 'Python AI failed to start on port 8000\n' >&2
    exit 1
  fi
  sleep 0.1
done

/app/game-server &
game_pid=$!

wait -n "$game_pid" "$ai_pid"
