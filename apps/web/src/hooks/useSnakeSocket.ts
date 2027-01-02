import { useCallback, useEffect, useRef, useState } from 'react';
import { Direction, GameOverMsg, PacketLog, StateTickMsg } from '../types/game';
import { WS_BASE } from '../serverUrls';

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
  const [closeReason, setCloseReason] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const wsRef = useRef<WebSocket | null>(null);
  const seqRef = useRef(0);
  const sendDueRef = useRef(0);
  const pendingSends = useRef(new Set<ReturnType<typeof setTimeout>>());
  const lagRef = useRef(simulatedLagMs);
  lagRef.current = simulatedLagMs;

  const emitLog = useCallback(
    (type: PacketLog['type'], summary: string, raw?: unknown) => {
      if (!onPacket) return;
      onPacket({
        id: `${Date.now()}_${Math.random()}`,
        ts: new Date().toISOString().split('T')[1].slice(0, 11),
        source: label,
        type,
        summary,
        raw,
      });
    },
    [label, onPacket]
  );

  useEffect(() => {
    if (!roomId) return;
    setCloseReason(null);
    setGameOver(null);
    setGameState(null);
    setPrevState(null);
    setConnected(false);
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
      let lastDeliveryAt = 0;
      const pendingDeliveries = new Set<ReturnType<typeof setTimeout>>();

      ws.onopen = () => {
        setConnected(true);
        emitLog('CONNECT', `CONNECTED (${socketId})`);
      };

      ws.onclose = (event) => {
        setConnected(false);
        setCloseReason(current => current || event.reason || 'connection_lost');
        emitLog('DISCONNECT', 'DISCONNECTED', { code: event.code, reason: event.reason });
      };

      ws.onmessage = (event) => {
        const deliver = () => {
          if (wsRef.current !== ws) return;
          try {
            const data = JSON.parse(event.data);
            if (data.type === 'ROOM_ERROR' && typeof data.reason === 'string') {
              setCloseReason(data.reason);
              if (data.ack && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ERROR_ACK' }));
            } else if (data.type === 'PONG') {
              const rtt = Math.max(1, Date.now() - data.clientTime);
              setPingMs(rtt);
              emitLog('PONG', `PONG (${rtt}ms RTT)`, data);
            } else if (data.type === 'STATE_TICK') {
              setGameState((prev) => {
                setPrevState(prev);
                return data;
              });
              setLastTickAt(Date.now());
              if (data.tick % 10 === 0 && data.tick !== lastSampledTick) {
                lastSampledTick = data.tick;
                emitLog('STATE_TICK', `STATE_TICK #${data.tick} (${data.snakes.length} snakes, ${data.food.length} food)`, data);
              }
              else if (data.events?.length > 0) {
                emitLog('STATE_TICK', `TICK #${data.tick} [${data.events.join(',')}]`, data);
              }
            } else if (data.type === 'GAME_OVER') {
              setGameOver(data);
              emitLog('GAME_OVER', `GAME_OVER (${data.reason})`, data);
            }
          } catch {
            // ignore malformed frames
          }
        };

        // Keep WebSocket ordering when the simulated delay changes mid-stream.
        const due = Math.max(performance.now() + lagRef.current, lastDeliveryAt);
        lastDeliveryAt = due;
        const delay = Math.max(0, due - performance.now());
        if (delay > 0) {
          const timer = setTimeout(() => {
            pendingDeliveries.delete(timer);
            deliver();
          }, delay);
          pendingDeliveries.add(timer);
        } else {
          deliver();
        }
      };

      const pingInterval = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          const clientTime = Date.now();
          const timer = setTimeout(() => {
            pendingDeliveries.delete(timer);
            if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'PING', clientTime }));
          }, lagRef.current);
          pendingDeliveries.add(timer);
        }
      }, 1500);

      return () => {
        clearInterval(pingInterval);
        pendingDeliveries.forEach(clearTimeout);
        pendingDeliveries.clear();
        pendingSends.current.forEach(clearTimeout);
        pendingSends.current.clear();
        sendDueRef.current = 0;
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
  }, [roomId, playerName, socketId, emitLog, attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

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
          emitLog('INPUT', `INPUT dir=${dir || 'HOLD'} boost=${boost}`, payload);
        }
      };

      const due = Math.max(performance.now() + lagRef.current, sendDueRef.current);
      sendDueRef.current = due;
      const delay = Math.max(0, due - performance.now());
      if (delay > 0) {
        const timer = setTimeout(() => {
          pendingSends.current.delete(timer);
          transmit();
        }, delay);
        pendingSends.current.add(timer);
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
    emitLog('READY', 'READY', { type: 'READY' });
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
    closeReason,
    retry,
    sendInput,
    sendReady,
  };
}
