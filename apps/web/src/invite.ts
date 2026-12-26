import type { ControlScheme } from './types/game';
import type { Lang } from './i18n/translations';

export type PlayerWindowSide = 'left' | 'right';

const playerWindows = {
  left: { name: 'Player_1', controls: 'WASD', target: 'snake_player_1' },
  right: { name: 'Player_2', controls: 'ARROWS', target: 'snake_player_2' },
} as const;

export function getInviteUrl(roomId: string, playerName: string, controls?: ControlScheme, lang?: Lang) {
  const url = new URL('/', window.location.origin);
  url.searchParams.set('room', roomId);
  url.searchParams.set('player', playerName);
  if (controls) url.searchParams.set('controls', controls);
  if (lang) url.searchParams.set('lang', lang);
  return url.href;
}

export function getPlayerWindowUrl(roomId: string, side: PlayerWindowSide, lang?: Lang) {
  const { name, controls } = playerWindows[side];
  const url = new URL(getInviteUrl(roomId, name, controls, lang));
  url.searchParams.set('window', side);
  return url.href;
}

export function openPlayerWindow(side: PlayerWindowSide, url = 'about:blank', currentSide?: PlayerWindowSide) {
  const screen = window.screen as Screen & { availLeft?: number; availTop?: number };
  const halfWidth = Math.floor(screen.availWidth / 2);
  const leftEdge = screen.availLeft ?? window.screenX - (currentSide === 'right' ? halfWidth : 0);
  const top = screen.availTop ?? window.screenY;
  const left = leftEdge + (side === 'right' ? halfWidth : 0);
  const features = `popup=yes,width=${halfWidth},height=${screen.availHeight},top=${top},left=${left}`;
  const popup = window.open(url, playerWindows[side].target, features);

  // Fit the outer frame into the half when the feature string sizes the viewport.
  popup?.resizeTo(halfWidth, screen.availHeight);
  popup?.moveTo(left, top);
  return popup;
}
