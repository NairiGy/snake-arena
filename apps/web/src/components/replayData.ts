import type { Point, SnakeState } from '../types/game';

export interface ReplaySummary {
  replayId: string;
  createdAt?: string;
  totalTicks: number;
  reason: string;
  winnerId?: string | null;
  snakes?: SnakeState[];
  analyticsStatus?: 'pending' | 'failed' | 'ready';
}

export interface ReplayFrame {
  tick: number;
  snakes: SnakeState[];
  food: Point[];
  events?: string[] | null;
}

export interface ReplayInput {
  tick: number;
  playerId: string;
  boost: boolean;
}

export interface ReplayData extends ReplaySummary {
  frames: ReplayFrame[];
  inputHistory?: ReplayInput[] | null;
  analytics?: {
    heatmap: number[][];
    totalInputs: number;
    aggression?: Record<string, number>;
  } | null;
}

export interface LeaderboardEntry {
  name: string;
  wins: number;
  points: number;
  isBot: boolean;
}

export type ReplayEventKind = 'EAT' | 'STUNNED' | 'BOOST';

export interface ReplayEvent {
  tick: number;
  playerId: string;
  kind: ReplayEventKind;
}

export interface PlayerStats {
  id: string;
  name: string;
  score: number;
  isBot: boolean;
  food: number;
  collisions: number;
  boostTicks: number;
  inputs: number;
  heatmap: number[][];
}

const GRID_SIZE = 40;

function emptyGrid(): number[][] {
  return Array.from({ length: GRID_SIZE }, () => Array<number>(GRID_SIZE).fill(0));
}

function normalizeGrid(grid: number[][]): number[][] {
  const max = Math.max(1, ...grid.flat());
  return grid.map(row => row.map(value => value / max));
}

export function analyzeReplay(replay: ReplayData): { players: PlayerStats[]; events: ReplayEvent[] } {
  const players = new Map<string, PlayerStats>();
  const events: ReplayEvent[] = [];
  const previous = new Map<string, SnakeState>();
  const lastBoostTick = new Map<string, number>();
  const ensurePlayer = (snake: SnakeState) => {
    let player = players.get(snake.id);
    if (!player) {
      player = {
        id: snake.id, name: snake.name, score: snake.score, isBot: snake.isBot,
        food: 0, collisions: 0, boostTicks: 0, inputs: 0, heatmap: emptyGrid(),
      };
      players.set(snake.id, player);
    }
    player.score = snake.score;
    return player;
  };

  for (const frame of replay.frames) {
    for (const snake of frame.snakes) {
      const player = ensurePlayer(snake);
      if (snake.boosting) player.boostTicks++;
      if (snake.alive) {
        for (const { x, y } of snake.body) {
          if (x >= 0 && x < GRID_SIZE && y >= 0 && y < GRID_SIZE) player.heatmap[y][x]++;
        }
      }
      // Older recordings may lack event data. Recover food and collision counts
      // from state transitions where possible.
      if (frame.events == null) {
        const last = previous.get(snake.id);
        const eaten = last ? Math.max(0, Math.round((snake.score - last.score) / 10)) : 0;
        for (let i = 0; i < eaten; i++) {
          player.food++;
          events.push({ tick: frame.tick, playerId: snake.id, kind: 'EAT' });
        }
        if ((snake.stunTicks ?? 0) > 0 && (last?.stunTicks ?? 0) === 0) {
          player.collisions++;
          events.push({ tick: frame.tick, playerId: snake.id, kind: 'STUNNED' });
        }
        if (snake.boosting && !last?.boosting) {
          events.push({ tick: frame.tick, playerId: snake.id, kind: 'BOOST' });
        }
      }
      previous.set(snake.id, snake);
    }
    for (const raw of frame.events ?? []) {
      const match = /^(.*)_(EAT|STUNNED|BOOST)$/.exec(raw);
      if (!match) continue;
      const [, playerId, value] = match;
      const kind = value as ReplayEventKind;
      const player = players.get(playerId);
      if (!player) continue;
      if (kind === 'EAT') player.food++;
      if (kind === 'STUNNED') player.collisions++;
      // A boost event is emitted every tick. Show only the start on the timeline.
      const duplicateBoost = kind === 'BOOST' && lastBoostTick.get(playerId) === frame.tick - 1;
      if (kind === 'BOOST') lastBoostTick.set(playerId, frame.tick);
      if (!duplicateBoost) events.push({ tick: frame.tick, playerId, kind });
    }
  }
  for (const snake of replay.snakes ?? []) ensurePlayer(snake);
  for (const input of replay.inputHistory ?? []) {
    const player = players.get(input.playerId);
    if (player) player.inputs++;
  }
  for (const player of players.values()) player.heatmap = normalizeGrid(player.heatmap);
  return { players: [...players.values()], events };
}

export async function fetchJson<T>(url: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return await response.json() as T;
}

export function sampleUrl(): string {
  return `${import.meta.env.BASE_URL}sample.json`;
}
