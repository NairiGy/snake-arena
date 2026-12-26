import { useCallback, useEffect, useRef } from 'react';
import type { ControlScheme, Direction } from '../types/game';

interface CrossWindowOptions {
  roomId: string;
  enabled: boolean;
  playing: boolean;
  myScheme: ControlScheme;
  onMyInput: (dir: Direction | '', boost: boolean) => void;
  onRemoteReady?: () => void;
}

const steering: Record<ControlScheme, Record<string, Direction>> = {
  WASD: { KeyW: 'UP', KeyA: 'LEFT', KeyS: 'DOWN', KeyD: 'RIGHT' },
  ARROWS: { ArrowUp: 'UP', ArrowLeft: 'LEFT', ArrowDown: 'DOWN', ArrowRight: 'RIGHT' },
};

const boostKeys: Record<string, ControlScheme> = {
  ShiftLeft: 'WASD',
  ShiftRight: 'ARROWS',
  Space: 'ARROWS',
};

export function useCrossWindowControls({
  roomId,
  enabled,
  playing,
  myScheme,
  onMyInput,
  onRemoteReady,
}: CrossWindowOptions) {
  const channelRef = useRef<BroadcastChannel | null>(null);
  const playingRef = useRef(playing);
  playingRef.current = playing;

  useEffect(() => {
    if (!enabled || !roomId) return;

    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`snake_room_${roomId}`);
    channelRef.current = channel;
    const activeBoosts = { WASD: new Set<string>(), ARROWS: new Set<string>() };

    const dispatchForScheme = (targetScheme: ControlScheme, dir: Direction | '', boost: boolean) => {
      if (!playingRef.current) return;
      if (targetScheme === myScheme) {
        onMyInput(dir, boost);
      } else {
        channel?.postMessage({ type: 'REMOTE_INPUT', targetScheme, dir, boost });
      }
    };

    if (channel) {
      channel.onmessage = ({ data: msg }) => {
        if (msg?.type === 'SYNC_READY') {
          onRemoteReady?.();
        } else if (msg?.type === 'REMOTE_INPUT' && msg.targetScheme === myScheme && playingRef.current) {
          onMyInput(msg.dir, msg.boost);
        }
      };
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (!playingRef.current) return;
      if (event.target instanceof Element && event.target.closest('dialog, input, textarea, select, [contenteditable]')) return;

      const { code } = event;
      const boostScheme = boostKeys[code];
      if (boostScheme) {
        if (code === 'Space') event.preventDefault();
        const held = activeBoosts[boostScheme];
        if (held.has(code)) return;
        held.add(code);
        if (held.size === 1) dispatchForScheme(boostScheme, '', true);
        return;
      }

      const wasd = steering.WASD[code];
      const arrows = steering.ARROWS[code];
      if (wasd) dispatchForScheme('WASD', wasd, activeBoosts.WASD.size > 0);
      if (arrows) {
        event.preventDefault();
        dispatchForScheme('ARROWS', arrows, activeBoosts.ARROWS.size > 0);
      }
    };

    const onKeyUp = ({ code }: KeyboardEvent) => {
      const scheme = boostKeys[code];
      if (scheme && activeBoosts[scheme].delete(code) && activeBoosts[scheme].size === 0) {
        dispatchForScheme(scheme, '', false);
      }
    };

    const releaseBoosts = () => {
      for (const scheme of ['WASD', 'ARROWS'] as const) {
        if (activeBoosts[scheme].size === 0) continue;
        activeBoosts[scheme].clear();
        dispatchForScheme(scheme, '', false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', releaseBoosts);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', releaseBoosts);
      releaseBoosts();
      channel?.close();
      channelRef.current = null;
    };
  }, [roomId, enabled, myScheme, onMyInput, onRemoteReady]);

  return useCallback(() => {
    channelRef.current?.postMessage({ type: 'SYNC_READY' });
  }, []);
}
