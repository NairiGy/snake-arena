# Snake Arena

[Play the live demo](https://snake-arena-5zgx.onrender.com/) · [Benchmark results](docs/benchmarks.md) · [CI runs](https://github.com/NairiGy/snake-arena/actions/workflows/ci.yml)

Play a 60-second match, inspect the WebSocket messages behind each move and replay the action with movement heatmaps. The network sandbox runs two independent clients against the same Go simulation. You can delay either client and see how their views diverge.

![Two live clients showing the same match with a 300 ms delay on Client 2 and the WebSocket inspector between them](docs/preview.png)

## Try it

- **Play vs bot** starts a match without waiting for another player. Easy reacts every fourth tick. Normal considers a move each tick. Hard also uses boost when it has room. All three use a flood-fill search and wrap-around food distance.
- **Open network sandbox** and select **Ready both players**. Expand **Network experiment** and apply 300 ms to Client 2. Compare the tick counters. Client 2 should trail by roughly three ticks. With 300 ms added each way, its ping round trip should increase by about 600 ms. Pause the stream and expand a raw packet. The inspector samples regular snapshots once per second and includes game events.
- **View sample replay** works on phones. Scrub the recording, choose a player’s heatmap or jump to a collision. The sample comes from a local scripted match against the normal bot. The startup page also plays it while the hosted server wakes up.
- **Find match** waits up to 20 seconds for another player before requesting a bot. **Create private room** lets a friend join by code or link. **Open two windows** runs paired clients on one desktop and requires popups.

Player 1 uses WASD and left Shift. Player 2 uses the arrow keys and right Shift in split-screen. Edges wrap. Food gives 10 points. Boost doubles speed and can shed tail segments when length exceeds three. A collision stuns the snake for 1.5 seconds and deducts up to 30 points. The higher score wins at tick 600.

## Run locally

With Docker Compose, run the following command at the repository root and open [the local lobby](http://127.0.0.1:5173/).

```sh
docker compose up --build
```

Compose runs the Vite client on 5173 and Go on 8080. Python is internal to the Compose network. SQLite lives in the game-data volume. Use `docker compose down` to stop the stack.

For development without Docker, install Go 1.22, Python 3.12, Node.js 22.18+ and Bash. Run `bash start-dev.sh` to install dependencies and start all three services. The script uses ports 5173, 8080 and 8000 by default.

## Architecture

```mermaid
flowchart LR
    Browser["React + TypeScript / Canvas"]
    Go["Go HTTP API and WebSocket hub"]
    Engine["Room loop / 40 × 40 grid / 10 Hz"]
    Python["Python / FastAPI"]
    Bot["BFS flood-fill bot"]
    Analytics["NumPy heatmap"]
    Store[("SQLite")]

    Browser <-->|"Rooms, replays, scores"| Go
    Browser <-->|"Inputs and snapshots over WS"| Go
    Go <--> Engine
    Go -->|"Spawn bot or analyze match"| Python
    Python --> Bot
    Python --> Analytics
    Bot <-->|"Same gameplay protocol"| Go
    Analytics --> Go
    Go <--> Store
```

- **Server authority.** The [engine](apps/game-server/engine.go) queues two direction changes per snake and resolves movement, food, stuns and scores. React interpolates the snapshots. A fixed 100 ms step keeps the protocol easy to inspect. Full snapshots cost more bandwidth as snakes grow.
- **Room lifecycle.** [Room admission](apps/game-server/rooms.go) limits each room to two players. Waiting and ready rooms expire after five minutes. A pre-match disconnect clears readiness and cancels the countdown. Leaving during play forfeits the round. Forfeits do not generate replays or leaderboard points. A private rematch creates a fresh link. Quick Match queues again.
- **Failure handling.** A bot must join after the spawn request succeeds. A failed request or missing connection returns a retry option. Go commits the finished replay before sending the result. Python analysis runs separately. The [viewer](apps/web/src/components/ReplayViewer.tsx) refreshes pending analytics and can compute individual heatmaps from frames if Python fails.
- **Storage.** [SQLite](apps/game-server/store.go) retains the latest 100 compressed recordings and keeps cumulative scores by display name and bot flag. At startup, a legacy `DATA_DIR/store.json` is imported once and left intact. The hosted demo uses local ephemeral storage. Use a persistent volume to keep data across replacements.

## Measurements and limits

A local run with **100 rooms and 200 WebSockets** recorded a mean snapshot interval of **100.00 ms** and a p99 of **111.56 ms** over ten seconds of gameplay. The [reproducible benchmark](docs/benchmarks.md) covers tick delivery, payload size, heap usage and replay compression.

One Go process owns all active rooms. Scaling out would require routing both sockets to the same owner, sharing matchmaking state and moving durable records to shared storage. Leaderboard names are shared demo labels. The app has no authenticated player identity or mid-match resume.

## Tests

From the repository root with a Python virtual environment active, run

```sh
go -C apps/game-server vet ./...
go -C apps/game-server test -race ./...
python -m pip install -r apps/ai-service/requirements.txt pytest
python -m pytest -q apps/ai-service
npm --prefix apps/web ci
npm --prefix apps/web run build
node --experimental-strip-types --test apps/web/tests/replay.test.mjs
```

The Go race detector needs a supported C compiler. Linux CI runs it. For the browser suite, keep the Compose stack running and execute

```sh
cd apps/web
npx playwright install chromium
BASE_URL=http://127.0.0.1:5173 npm run test:e2e
```

[CI](.github/workflows/ci.yml) runs the browser tests against the same single-origin Docker target used by Render. The [static startup site](deploy/redirect/build.sh) builds separately with `SNAKE_HOST` set to the game service hostname.
