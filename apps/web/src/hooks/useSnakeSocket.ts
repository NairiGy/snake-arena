import { useCallback, useEffect, useRef, useState } from 'react';
import { Direction, GameOverMsg, PacketLog, StateTickMsg } from '../types/game';

const WS_BASE = import.meta.env.VITE_WS_URL || 'ws://127.0.0.1:8080/ws';

interface UseSnakeSocketOptions {
  roomId: string;
  playerName: string;
  label: string; // e.g. "P1" or "P2"
  simulatedLagMs: number;
  onPacket?: (log: PacketLog) => void;
}

export function useSnakeSocket({
  roomId,
  playerName,
  label,
  simulatedLagMs,
  onPacket,
}: UseSnakeSocketOptions) {
  const [connected, setConnected] = useState(false);
  const [socketId] = useState(() => `sock_${Math.random().toString(36).slice(2, 7)}`);
  const [pingMs, setPingMs] = useState<number>(0);
  const [gameState, setGameState] = useState<StateTickMsg | null>(null);
  const [prevState, setPrevState] = useState<StateTickMsg | null>(null);
  const [lastTickAt, setLastTickAt] = useState<number>(Date.now());
  const [gameOver, setGameOver] = useState<GameOverMsg | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const seqRef = useRef(0);
  const lagRef = useRef(simulatedLagMs);
  lagRef.current = simulatedLagMs;

  const emitLog = useCallback(
    (type: PacketLog['type'], summary: string) => {
      if (!onPacket) return;
      onPacket({
        id: `${Date.now()}_${Math.random()}`,
        ts: new Date().toISOString().split('T')[1].slice(0, 11),
        source: label,
        type,
        summary,
      });
    },
    [label, onPacket]
  );

  useEffect(() => {
    if (!roomId) return;
    const url = `${WS_BASE}?roomId=${encodeURIComponent(roomId)}&name=${encodeURIComponent(playerName)}`;
    let disposeSocket: (() => void) | undefined;

    // Let React discard its development-only first effect before joining the room.
    const connectTimer = setTimeout(() => {
      disposeSocket = connectSocket();
    }, 0);

    function connectSocket() {
      const ws = new WebSocket(url);
      wsRef.current = ws;
      let lastSampledTick: number | undefined;

      ws.onopen = () => {
        setConnected(true);
        emitLog('CONNECT', `CONNECTED (${socketId})`);
      };

      ws.onclose = () => {
        setConnected(false);
        emitLog('DISCONNECT', 'DISCONNECTED');
      };

      ws.onmessage = (event) => {
        const deliver = () => {
          if (wsRef.current !== ws) return;
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'PONG') {
              const rtt = Math.max(1, Date.now() - data.clientTime);
              setPingMs(rtt);
              emitLog('PONG', `PONG (${rtt}ms RTT)`);
            } else if (data.type === 'STATE_TICK') {
              setGameState((prev) => {
                setPrevState(prev);
                return data;
              });
              setLastTickAt(Date.now());
              if (data.tick % 10 === 0 && data.tick !== lastSampledTick) {
                lastSampledTick = data.tick;
                emitLog('STATE_TICK', `STATE_TICK #${data.tick} (${data.snakes.length} snakes, ${data.food.length} food)`);
              }
              if (data.events?.length > 0) {
                emitLog('STATE_TICK', `TICK #${data.tick} [${data.events.join(',')}]`);
              }
            } else if (data.type === 'GAME_OVER') {
              setGameOver(data);
              emitLog('GAME_OVER', `GAME_OVER (${data.reason})`);
            }
          } catch {
            // ignore malformed frames
          }
        };

        if (lagRef.current > 0) {
          setTimeout(deliver, lagRef.current);
        } else {
          deliver();
        }
      };

      const pingInterval = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'PING', clientTime: Date.now() }));
        }
      }, 1500);

      return () => {
        clearInterval(pingInterval);
        wsRef.current = null;
        ws.onopen = null;
        ws.onclose = null;
        ws.onmessage = null;
        ws.close();
      };
    }

    return () => {
      clearTimeout(connectTimer);
      disposeSocket?.();
    };
  }, [roomId, playerName, socketId, emitLog]);

  const sendInput = useCallback(
    (dir: Direction | '', boost: boolean) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;

      seqRef.current += 1;
      const payload = {
        type: 'INPUT',
        dir,
        boost,
        seq: seqRef.current,
        clientTime: Date.now(),
      };

      const transmit = () => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(payload));
          emitLog('INPUT', `INPUT dir=${dir || 'HOLD'} boost=${boost}`);
        }
      };

      if (lagRef.current > 0) {
        setTimeout(transmit, lagRef.current);
      } else {
        transmit();
      }
    },
    [emitLog]
  );

  const sendReady = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify({ type: 'READY' }));
    emitLog('READY', 'READY');
    return true;
  }, [emitLog]);

  return {
    connected,
    socketId,
    pingMs,
    gameState,
    prevState,
    lastTickAt,
    gameOver,
    sendInput,
    sendReady,
  };
}
