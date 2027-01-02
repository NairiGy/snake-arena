import asyncio
import json
import os
from collections import deque
from typing import Any, Dict, List, Literal, Optional, Set, Tuple
from urllib.parse import urlencode

import numpy as np
import websockets
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(title="Snake Arena AI & Analytics Service")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

GAME_SERVER_WS_URL = os.getenv("GAME_SERVER_WS_URL", "ws://127.0.0.1:8080/ws")
GRID_SIZE = 40

DIRS: Dict[str, Tuple[int, int]] = {
    "UP": (0, -1),
    "DOWN": (0, 1),
    "LEFT": (-1, 0),
    "RIGHT": (1, 0),
}

OPPOSITES: Dict[str, str] = {
    "UP": "DOWN",
    "DOWN": "UP",
    "LEFT": "RIGHT",
    "RIGHT": "LEFT",
}


class SpawnBotRequest(BaseModel):
    roomId: str
    token: str = ""
    difficulty: Literal["easy", "normal", "hard"] = "normal"
    botName: Optional[str] = "PyBot_BFS"


def bfs_reachable_count(start: Tuple[int, int], blocked: Set[Tuple[int, int]], limit: int = 250) -> int:
    if start in blocked:
        return 0

    visited = {start}
    queue = deque([start])

    while queue and len(visited) < limit:
        cx, cy = queue.popleft()
        for dx, dy in DIRS.values():
            pos = ((cx + dx) % GRID_SIZE, (cy + dy) % GRID_SIZE)
            if pos not in blocked and pos not in visited:
                visited.add(pos)
                queue.append(pos)

    return len(visited)


def choose_best_move(state: Dict[str, Any], my_id: str, difficulty: str = "normal") -> Tuple[str, bool]:
    snakes_list: List[Dict[str, Any]] = state.get("snakes", [])
    me = next((s for s in snakes_list if s.get("id") == my_id), None)
    if not me or not me.get("alive"):
        return "UP", False

    body: List[Dict[str, int]] = me.get("body", [])
    if not body:
        return "UP", False

    head = (body[0]["x"], body[0]["y"])
    current_dir = me.get("dir", "UP")
    food_list = [(f["x"], f["y"]) for f in state.get("food", [])]

    blocked: Set[Tuple[int, int]] = set()
    for s in snakes_list:
        if not s.get("alive") or s.get("stunTicks", 0) > 0:
            continue
        segs = s.get("body", [])
        for seg in segs[:-1]:
            blocked.add((seg["x"], seg["y"]))

    if difficulty == "easy" and state.get("tick", 0) % 4:
        return current_dir, False

    best_dir = current_dir
    best_score = -1e9
    best_boost = False

    for direction, (dx, dy) in DIRS.items():
        if direction == OPPOSITES.get(current_dir):
            continue

        nx, ny = (head[0] + dx) % GRID_SIZE, (head[1] + dy) % GRID_SIZE
        if (nx, ny) in blocked:
            continue

        open_space = bfs_reachable_count((nx, ny), blocked)
        if open_space == 0:
            continue

        min_food_dist = 40
        if food_list:
            min_food_dist = min(
                min(abs(nx - fx), GRID_SIZE - abs(nx - fx))
                + min(abs(ny - fy), GRID_SIZE - abs(ny - fy))
                for fx, fy in food_list
            )

        trap_penalty = -500.0 if open_space < len(body) else 0.0
        score = (open_space * 2.5) - (min_food_dist * 4.0) + trap_penalty

        if score > best_score:
            best_score = score
            best_dir = direction
            best_boost = (
                difficulty == "hard"
                and open_space > 120
                and min_food_dist <= 5
                and len(body) > 5
                and ((nx + dx) % GRID_SIZE, (ny + dy) % GRID_SIZE) not in blocked
            )

    return best_dir, best_boost


async def run_bot_client(room_id: str, bot_name: str, token: str, difficulty: str) -> None:
    query = urlencode(dict(roomId=room_id, name=bot_name, isBot="true", token=token))
    uri = f"{GAME_SERVER_WS_URL}?{query}"
    my_id: Optional[str] = None
    seq = 0

    try:
        async with websockets.connect(uri) as ws:
            async for raw_msg in ws:
                data = json.loads(raw_msg)
                if data.get("type") == "STATE_TICK":
                    status = data.get("status")
                    if status == "GAME_OVER":
                        break

                    snakes_list = data.get("snakes", [])
                    if not my_id:
                        for sdata in snakes_list:
                            if sdata.get("isBot") and sdata.get("name") == bot_name:
                                my_id = sdata.get("id")
                                break

                    if status == "PLAYING" and my_id:
                        direction, boost = choose_best_move(data, my_id, difficulty)
                        seq += 1
                        await ws.send(
                            json.dumps(
                                {
                                    "type": "INPUT",
                                    "dir": direction,
                                    "boost": boost,
                                    "seq": seq,
                                }
                            )
                        )
    except Exception as exc:
        print(f"[PyBot] Disconnected from room {room_id}: {exc}")


@app.get("/health")
async def health() -> Dict[str, str]:
    return {"status": "ok", "service": "ai-service"}


@app.post("/spawn-bot")
async def spawn_bot(req: SpawnBotRequest) -> Dict[str, str]:
    asyncio.create_task(run_bot_client(req.roomId, req.botName or "PyBot_BFS", req.token, req.difficulty))
    return {"status": "spawned", "roomId": req.roomId}


@app.post("/analyze-match")
async def analyze_match(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Builds a full-match 40x40 spatial heatmap from recorded frames and boost aggression metrics."""
    grid = np.zeros((GRID_SIZE, GRID_SIZE), dtype=np.float32)
    frames: List[Dict[str, Any]] = payload.get("frames", [])
    input_history: List[Dict[str, Any]] = payload.get("inputHistory", [])

    if frames:
        for frame in frames:
            for s in frame.get("snakes", []):
                if not s.get("alive"):
                    continue
                for seg in s.get("body", []):
                    x, y = seg.get("x", 0), seg.get("y", 0)
                    if 0 <= x < GRID_SIZE and 0 <= y < GRID_SIZE:
                        grid[y, x] += 1.0
    else:
        for s in payload.get("snakes", []):
            for seg in s.get("body", []):
                x, y = seg.get("x", 0), seg.get("y", 0)
                if 0 <= x < GRID_SIZE and 0 <= y < GRID_SIZE:
                    grid[y, x] += 1.0

    boost_counts: Dict[str, int] = {}
    total_inputs: Dict[str, int] = {}
    for rec in input_history:
        pid = rec.get("playerId", "unknown")
        total_inputs[pid] = total_inputs.get(pid, 0) + 1
        if rec.get("boost"):
            boost_counts[pid] = boost_counts.get(pid, 0) + 1

    max_val = float(grid.max()) if grid.max() > 0 else 1.0
    normalized_heatmap = np.round(grid / max_val, 2).tolist()

    aggression = {
        pid: round(boost_counts.get(pid, 0) / max(count, 1), 2)
        for pid, count in total_inputs.items()
    }

    return {
        "heatmap": normalized_heatmap,
        "aggression": aggression,
        "totalInputs": sum(total_inputs.values()),
    }
