# Polyglot Snake Arena

Play an authoritative multiplayer Snake match on a 40 × 40 grid. Split-screen uses two independent WebSocket clients in one browser. The Python opponent joins through the same socket API as a human player.

## Run locally

### Docker Compose

```sh
docker compose up --build --wait
```

Open [Snake Arena](http://127.0.0.1:5173). The Go API is available at [http://127.0.0.1:8080/health](http://127.0.0.1:8080/health). The Python service is internal to the Compose network, and a named volume keeps replays and leaderboard data across restarts.

Stop the stack with `docker compose down`.

### Without Docker

Use Go 1.22 or later, Python 3.12 with `venv`, Node.js 22.12 or later with npm, and Bash. On Windows, run from WSL with the tools installed inside WSL or use Git Bash with native tools on its path.

```sh
bash start-dev.sh
```

The script creates the AI virtual environment, installs the dependencies, builds the Go server, and starts the Go API, Python AI, and Vite. Open [Snake Arena](http://127.0.0.1:5173). Press Ctrl+C to stop the stack. Match data is stored in `data/store.json`.

Use `PORT`, `AI_PORT`, and `WEB_PORT` to change the default ports of 8080, 8000, and 5173. Set `GO` or `PYTHON` to select an executable outside your path.

## Play and inspect a match

- **Split-screen** opens two sockets. Player 1 uses WASD and left Shift. Player 2 uses the arrow keys and right Shift or Enter. Each client reports RTT and server tick and has its own latency slider. The packet inspector shows input and game events.
- **Bot mode** runs a Python flood-fill opponent that weighs reachable space and food distance. **Quick Match** waits up to 20 seconds for another player. **Play vs Bot Now** ends that wait immediately.
- **Invite room** gives you a room code. Share it so a second player can enter it from the lobby.
- **Replays** support play, pause, scrubbing, 1× and 2× speeds, and the spatial heatmap. The match result and replay are available before analytics finishes. If you open a replay before the heatmap is ready, reopen it once analysis has completed.

## Architecture

```mermaid
flowchart LR
    Browser["React / Vite browser client"]
    Go["Go HTTP API and WebSocket hub"]
    Engine["Per-room authoritative engine<br/>40 × 40 grid · 10 Hz ticks"]
    Python["Python FastAPI"]
    Bot["BFS flood-fill bot"]
    Analytics["NumPy match analytics"]
    Store[("JSON replay and leaderboard store")]

    Browser <-->|"Health, rooms, replays, leaderboard"| Go
    Browser <-->|"Player inputs and state ticks over WS"| Go
    Go <-->|"Room state and queued inputs"| Engine
    Go -->|"Spawn bot and submit match frames"| Python
    Python --> Bot
    Python --> Analytics
    Bot <-->|"Bot inputs and state ticks over WS"| Go
    Analytics -->|"Heatmap and aggression metrics"| Go
    Go <-->|"Match results and replay analytics"| Store
```

Go owns movement, collision handling, the two-entry direction buffer, and boost. The browser renders server snapshots on Canvas with interpolated movement. Go saves replay frames at match end and enriches the saved record when Python analytics returns.

### Interfaces

| Interface | Purpose |
| --- | --- |
| `GET /api/health` | Go readiness check used by the lobby's status badge |
| `GET /health` | Go readiness check used by deployment probes |
| `POST /api/rooms?mode=...` | Create or match into a room |
| `GET /api/replays` and `GET /api/replays/:id` | Browse replay summaries and retrieve frames and analytics |
| `GET /api/leaderboard` | Read ranked match results |
| `/ws?roomId=...&name=...` | Exchange `INPUT`, `PING`, `STATE_TICK`, `PONG`, and `GAME_OVER` |
| Python `POST /spawn-bot` and `POST /analyze-match` | Internal bot and analytics endpoints |

## Deploy

### Render

Create a Blueprint from this repository's `main` branch. The root `render.yaml` defines a free Docker web service that serves React, the Go API, and WebSockets on one origin, with Python running inside the same container. Share the static site's URL to show the startup preview while the Docker service wakes. The preview opens the game when the server responds and carries over invite links. Players can also open the game directly from the preview.

The backend sleeps after 15 minutes without incoming traffic and can take about a minute to wake. The backend's filesystem is temporary, so replays and leaderboard entries can reset when the service sleeps, restarts, or redeploys. [Render Blueprints](https://render.com/docs/infrastructure-as-code) · [Render free instances](https://render.com/docs/free)

### Docker web service

Create a **Web Service** using the **Docker** runtime and the repository root as the build context. Use the root `Dockerfile`, set the health check path to `/health`, and select **Free** for a demo. The default image listens on Render's `PORT` or 10000 and binds Python only to the container's loopback interface.

Render's Free instance can take time to wake and uses an ephemeral filesystem. Replays and leaderboard entries on that instance can disappear on a restart, redeploy, or spin-down. [Render Free instance limits](https://render.com/docs/free) · [Render web services](https://render.com/docs/web-services)

To open the same full demo image locally at `http://127.0.0.1:8080`:

```sh
docker build -t snake-arena-backend .
docker run --rm -p 127.0.0.1:8080:10000 snake-arena-backend
```

### Frontend on Vercel or Cloudflare Pages

Create a Vite static site with root directory `apps/web`, build command `npm run build`, and output directory `dist`. Set both variables before building. [Vite static deployment guide](https://vite.dev/guide/static-deploy.html)

| Variable | Example |
| --- | --- |
| `VITE_API_URL` | `https://your-backend.onrender.com` |
| `VITE_WS_URL` | `wss://your-backend.onrender.com/ws` |

Vite embeds these URLs in the frontend build. Rebuild the static site after changing them.

## Verification

```sh
(cd apps/game-server && go test -v ./...)
(cd apps/web && npm ci && npm run build)
python3.12 -m venv apps/ai-service/.venv
(
  cd apps/ai-service
  .venv/bin/python -m pip install -r requirements.txt pytest
  .venv/bin/python -m pytest
)
```
