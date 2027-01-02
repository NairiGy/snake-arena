import { API_BASE } from './serverUrls';
import type { GameMode } from './types/game';

export type BotDifficulty = 'easy' | 'normal' | 'hard';

export async function createGameRoom(mode: GameMode, difficulty: BotDifficulty = 'normal') {
  const params = new URLSearchParams({ mode });
  if (mode === 'bot') params.set('difficulty', difficulty);
  const response = await fetch(`${API_BASE}/api/rooms?${params}`, {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Room creation failed');
  const data: unknown = await response.json();
  if (!data || typeof data !== 'object' || !('roomId' in data) ||
      typeof data.roomId !== 'string' || !data.roomId) {
    throw new Error('Missing room code');
  }
  return {
    roomId: data.roomId,
    matched: 'matched' in data ? data.matched : undefined,
  };
}
