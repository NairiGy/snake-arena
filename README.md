# Snake Arena

[Play the live demo](https://snake-arena-5zgx.onrender.com/)

![Snake Arena bot match with the live WebSocket packet stream](./docs/preview.png)

Play an authoritative multiplayer Snake match on a 40 × 40 grid. Split-screen uses two independent WebSocket clients in one browser. The Python opponent joins through the same socket API as a human player.

## Play and inspect a match

- **Arcade rules** feature wrap-around walls and 60-second score-attack matches. Body collisions stun you for 1.5 seconds and cost 30 points, with a minimum score of zero.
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
