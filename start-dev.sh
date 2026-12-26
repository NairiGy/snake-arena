#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")"
root="$(pwd -P)"

go_command="${GO:-go}"
python_command="${PYTHON:-python3}"
port="${PORT:-8080}"
ai_port="${AI_PORT:-8000}"
web_port="${WEB_PORT:-5173}"

for command_name in "$go_command" "$python_command" node npm; do
  if ! command -v "$command_name" >/dev/null; then
    printf 'Missing required command %s\n' "$command_name" >&2
    exit 1
  fi
done

venv="$root/apps/ai-service/.venv"
if [[ ! -d "$venv" ]]; then
  "$python_command" -m venv "$venv"
fi
venv_python="$venv/bin/python"
if [[ ! -x "$venv_python" ]]; then
  venv_python="$venv/Scripts/python.exe"
fi
"$venv_python" -m pip install --disable-pip-version-check -q -r apps/ai-service/requirements.txt
(cd apps/web && npm ci)

build_dir="$(mktemp -d)"
pids=()
cleanup() {
  for pid in "${pids[@]}"; do
    kill -TERM "$pid" 2>/dev/null || true
  done
  for pid in "${pids[@]}"; do
    wait "$pid" 2>/dev/null || true
  done
  rm -f -- "$build_dir/game-server" "$build_dir/game-server.exe"
  rmdir -- "$build_dir"
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT

binary="$build_dir/game-server"
if [[ "$("$go_command" env GOOS)" == windows ]]; then
  binary+=.exe
fi
(cd apps/game-server && "$go_command" build -o "$binary" .)

export PORT="$port"
export DATA_DIR="${DATA_DIR:-$root/data}"
export AI_SERVICE_URL="${AI_SERVICE_URL:-http://127.0.0.1:$ai_port}"
export GAME_SERVER_WS_URL="${GAME_SERVER_WS_URL:-ws://127.0.0.1:$port/ws}"
export VITE_API_URL="${VITE_API_URL:-http://127.0.0.1:$port}"
export VITE_WS_URL="${VITE_WS_URL:-ws://127.0.0.1:$port/ws}"
export PYTHONDONTWRITEBYTECODE=1

(cd apps/ai-service && exec "$venv_python" -m uvicorn main:app --host 127.0.0.1 --port "$ai_port") &
ai_pid=$!
pids+=("$ai_pid")

deadline=$((SECONDS + 15))
until (exec 3<>"/dev/tcp/127.0.0.1/$ai_port") 2>/dev/null; do
  if ! kill -0 "$ai_pid" 2>/dev/null || (( SECONDS >= deadline )); then
    printf 'Python AI failed to start on port %s\n' "$ai_port" >&2
    exit 1
  fi
  sleep 0.1
done

"$binary" &
pids+=("$!")
(cd apps/web && exec node node_modules/vite/bin/vite.js --host 127.0.0.1 --port "$web_port" --strictPort) &
pids+=("$!")

printf '\nSnake Arena starting at http://127.0.0.1:%s\n' "$web_port"
while true; do
  for pid in "${pids[@]}"; do
    if ! kill -0 "$pid" 2>/dev/null; then
      wait "$pid"
      exit 0
    fi
  done
  sleep 1
done
