export type Direction = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT';

export interface Point {
  x: number;
  y: number;
}

export interface SnakeState {
  id: string;
  name: string;
  body: Point[];
  dir: Direction;
  score: number;
  boosting: boolean;
  alive: boolean;
  isBot: boolean;
  ready?: boolean;
  stunTicks?: number;
}

export interface StateTickMsg {
  type: 'STATE_TICK';
  tick: number;
  status: 'WAITING' | 'READY_CHECK' | 'COUNTDOWN' | 'PLAYING' | 'GAME_OVER';
  countdownSecs?: number;
  remainingSecs: number;
  snakes: SnakeState[];
  food: Point[];
  events: string[];
}

export interface GameOverMsg {
  type: 'GAME_OVER';
  winnerId: string | null;
  reason: string;
  replayId: string;
  analytics?: {
    heatmap: number[][];
    aggression: Record<string, number>;
    totalInputs: number;
  };
}

export interface PacketLog {
  id: string;
  ts: string;
  source: string;
  type: 'CONNECT' | 'DISCONNECT' | 'INPUT' | 'READY' | 'PONG' | 'STATE_TICK' | 'GAME_OVER';
  summary: string;
  raw?: unknown;
}

export type GameMode = 'split_demo' | 'bot' | 'pvp_invite' | 'quick_match';
export type ControlScheme = 'WASD' | 'ARROWS';
export const QUICK_MATCH_SECONDS = 20;
