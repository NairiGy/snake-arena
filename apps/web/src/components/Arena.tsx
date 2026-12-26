import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { useCrossWindowControls } from '../hooks/useCrossWindowControls';
import { useSnakeSocket } from '../hooks/useSnakeSocket';
import { useLanguage } from '../i18n/LanguageContext';
import { useResponsiveCanvasSize } from '../hooks/useResponsiveCanvasSize';
import { getInviteUrl, getPlayerWindowUrl, openPlayerWindow, type PlayerWindowSide } from '../invite';
import { QUICK_MATCH_SECONDS, type ControlScheme, type Direction, type GameMode, type PacketLog } from '../types/game';
import { GameCanvas } from './GameCanvas';
import { Modal } from './Modal';
import { getSnakeColors } from './snakeColor';

const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8080';

interface ArenaProps {
  roomId: string;
  mode: GameMode;
  playerName: string;
  initialControlScheme?: ControlScheme;
  windowSide?: PlayerWindowSide;
  onExit: () => void;
  onOpenReplay: (replayId: string) => void;
}

const packetFilters = ['ALL', 'SERVER', 'INPUT'] as const;
type PacketFilter = (typeof packetFilters)[number];

function isServerPacket(packet: PacketLog) {
  return packet.type === 'STATE_TICK' || packet.type === 'GAME_OVER' || packet.type === 'PONG';
}

function ControlKeys({ scheme, boostKey, boostLabel }: { scheme: ControlScheme; boostKey: string; boostLabel?: string }) {
  const { t } = useLanguage();
  const movement = scheme === 'WASD' ? ['W', 'A', 'S', 'D'] : ['↑', '↓', '←', '→'];

  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="inline-flex items-center gap-1">
        {movement.map((key) => <kbd key={key}>{key}</kbd>)}
        <span>{t.moveLabel}</span>
      </span>
      <span className="inline-flex items-center gap-1">
        <kbd aria-label={boostLabel} title={boostLabel}>{boostKey}</kbd>
        <span>{t.boostLabel}</span>
      </span>
    </span>
  );
}

export function Arena({ roomId, mode, playerName, initialControlScheme, windowSide, onExit, onOpenReplay }: ArenaProps) {
  const { lang, t, ui } = useLanguage();
  const isSplit = mode === 'split_demo';
  const canvasSize = useResponsiveCanvasSize(isSplit);
  const isPrivateInvite = mode === 'pvp_invite';
  const isPlayerTwo = !isSplit && playerName === 'Player_2';
  const localName = isSplit ? 'Player_1 (WASD)' : playerName;
  const localLabel = isPlayerTwo ? 'P2' : 'P1';
  const otherSide = windowSide && (windowSide === 'left' ? 'right' : 'left');
  const inviteUrl = otherSide ? getPlayerWindowUrl(roomId, otherSide, lang) : getInviteUrl(
    roomId,
    isPlayerTwo ? 'Player_1' : 'Player_2',
    initialControlScheme ? (isPlayerTwo ? 'WASD' : 'ARROWS') : undefined,
    lang,
  );
  const localColors = getSnakeColors(localName);

  const [p1Lag, setP1Lag] = useState(0);
  const [p2Lag, setP2Lag] = useState(0);
  const [singleControlScheme, setSingleControlScheme] = useState<ControlScheme>(initialControlScheme ?? (isPlayerTwo ? 'ARROWS' : 'WASD'));
  const controlLabel = singleControlScheme === 'WASD' ? ui.wasdShift : ui.arrowsSpace;
  const [packets, setPackets] = useState<PacketLog[]>([]);
  const [packetFilter, setPacketFilter] = useState<PacketFilter>('ALL');
  const [inviteCopyStatus, setInviteCopyStatus] = useState<'copied' | 'manual' | null>(null);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [readySent, setReadySent] = useState(false);
  const [remoteReadyRequested, setRemoteReadyRequested] = useState(false);
  const [botFallbackSeconds, setBotFallbackSeconds] = useState(QUICK_MATCH_SECONDS);
  const [botRequest, setBotRequest] = useState<'idle' | 'requesting' | 'requested' | 'queue_closed' | 'error'>('idle');
  const otherWindow = useRef<Window | null>(null);

  const switchKeys = () => setSingleControlScheme((scheme) => scheme === 'WASD' ? 'ARROWS' : 'WASD');

  const pushPacket = useCallback((log: PacketLog) => {
    setPackets((prev) => [log, ...prev.slice(0, 39)]);
  }, []);

  const p1 = useSnakeSocket({
    roomId,
    playerName: localName,
    label: localLabel,
    simulatedLagMs: p1Lag,
    onPacket: pushPacket,
  });

  // Second independent WebSocket only mounts in Split-Screen Demo mode
  const p2 = useSnakeSocket({
    roomId: isSplit ? roomId : '',
    playerName: 'Player_2 (ARROWS)',
    label: 'P2',
    simulatedLagMs: p2Lag,
    onPacket: pushPacket,
  });

  const { sendInput: sendP1Input, sendReady: sendP1Ready, connected: p1Connected } = p1;
  const { sendInput: sendP2Input } = p2;
  const isPlaying = p1.gameState?.status === 'PLAYING';
  const isReadyCheck = p1.gameState?.status === 'READY_CHECK';
  const isWaitingForInvite = isPrivateInvite && p1.gameState?.status === 'WAITING';
  const isWaitingForQuickMatch = mode === 'quick_match' && p1.gameState?.status === 'WAITING';
  const isCountingDown = isWaitingForQuickMatch && botRequest !== 'requested' && botRequest !== 'queue_closed';
  const seconds = p1.gameState?.remainingSecs ?? 60;

  useEffect(() => {
    if (!isCountingDown) return;
    const deadline = Date.now() + QUICK_MATCH_SECONDS * 1000;
    setBotFallbackSeconds(QUICK_MATCH_SECONDS);
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setBotFallbackSeconds(remaining);
      if (remaining === 0) window.clearInterval(timer);
    }, 100);
    return () => window.clearInterval(timer);
  }, [isCountingDown, roomId]);

  const playBotNow = async () => {
    setBotRequest('requesting');
    const query = new URLSearchParams({ roomId });
    try {
      const response = await fetch(`${API_BASE}/api/rooms/spawn-bot?${query}`, { method: 'POST' });
      if (response.status === 409) {
        setBotRequest('queue_closed');
      } else {
        setBotRequest(response.ok ? 'requested' : 'error');
      }
    } catch {
      setBotRequest('error');
    }
  };

  let quickMatchWaitingLabel: string | undefined;
  if (isWaitingForQuickMatch && botRequest !== 'queue_closed') {
    quickMatchWaitingLabel = botFallbackSeconds === 0 || botRequest === 'requested'
      ? t.spawningBotNow
      : t.botFallbackIn(botFallbackSeconds);
  }

  const requestRemoteReady = useCallback(() => setRemoteReadyRequested(true), []);
  const broadcastReady = useCrossWindowControls({
    roomId,
    enabled: isPrivateInvite,
    playing: isPlaying,
    myScheme: singleControlScheme,
    onMyInput: sendP1Input,
    onRemoteReady: requestRemoteReady,
  });

  useEffect(() => {
    if (remoteReadyRequested && isReadyCheck && p1Connected && !readySent && sendP1Ready()) {
      setReadySent(true);
    }
  }, [remoteReadyRequested, isReadyCheck, p1Connected, readySent, sendP1Ready]);

  const markReady = () => {
    const p1Ready = sendP1Ready();
    const p2Ready = !isSplit || p2.sendReady();
    setReadySent(p1Ready && p2Ready);
    if (isPrivateInvite && p1Ready) broadcastReady();
  };

  // Global keyboard listener handling both WASD and Arrow schemes cleanly without window-focus issues
  useEffect(() => {
    if (!isPlaying || isPrivateInvite) return;
    let p1Boost = false;
    let p2Boost = false;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest('dialog')) return;
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }

      const wasdDir: Record<string, Direction> = {
        KeyW: 'UP',
        KeyS: 'DOWN',
        KeyA: 'LEFT',
        KeyD: 'RIGHT',
      };
      const arrowDir: Record<string, Direction> = {
        ArrowUp: 'UP',
        ArrowDown: 'DOWN',
        ArrowLeft: 'LEFT',
        ArrowRight: 'RIGHT',
      };

      if (isSplit) {
        if (e.code === 'ShiftLeft') {
          p1Boost = true;
          sendP1Input('', true);
        } else if (wasdDir[e.code]) {
          sendP1Input(wasdDir[e.code], p1Boost);
        }

        if (e.code === 'ShiftRight' || e.code === 'Enter') {
          p2Boost = true;
          sendP2Input('', true);
        } else if (arrowDir[e.code]) {
          sendP2Input(arrowDir[e.code], p2Boost);
        }
      } else {
        const activeMap = singleControlScheme === 'WASD' ? wasdDir : arrowDir;
        if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'Space') {
          p1Boost = true;
          sendP1Input('', true);
        } else if (activeMap[e.code]) {
          sendP1Input(activeMap[e.code], p1Boost);
        }
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (isSplit) {
        if (e.code === 'ShiftLeft') {
          p1Boost = false;
          sendP1Input('', false);
        }
        if (e.code === 'ShiftRight' || e.code === 'Enter') {
          p2Boost = false;
          sendP2Input('', false);
        }
      } else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'Space') {
        p1Boost = false;
        sendP1Input('', false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [isPlaying, isPrivateInvite, isSplit, singleControlScheme, sendP1Input, sendP2Input]);

  const copyInviteUrl = async () => {
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setInviteCopyStatus('copied');
    } catch {
      setInviteCopyStatus('manual');
    }
  };

  const openInvitedPlayer = () => {
    if (!otherSide) {
      window.open(inviteUrl, '_blank', 'noopener');
      return;
    }
    if (otherWindow.current && !otherWindow.current.closed) {
      otherWindow.current.focus();
      return;
    }
    otherWindow.current = openPlayerWindow(otherSide, inviteUrl, windowSide);
    setPopupBlocked(otherWindow.current === null);
  };

  const gameOverData = p1.gameOver || p2.gameOver;
  const activeSnakes = p1.gameState?.snakes || [];
  const visiblePackets = packets.filter((packet) =>
    packetFilter === 'ALL' || (packetFilter === 'SERVER' ? isServerPacket(packet) : packet.type === 'INPUT'),
  );

  return (
    <div
      className="mx-auto max-w-[1500px] px-4 py-6"
      style={{ '--canvas-size': `${canvasSize}px` } as CSSProperties}
    >
      {/* Top Room Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-2 border-[#18181B] bg-white p-4 shadow-[4px_4px_0px_#18181B]">
        <div className="flex items-center gap-3">
          <button
            onClick={onExit}
            className="border-2 border-[#18181B] bg-[#F4F4F0] px-3 py-1.5 font-mono text-xs font-bold hover:bg-[#E4E4E7]"
          >
            {t.backToLobby}
          </button>
          <div>
            <span className="font-mono text-xs font-bold text-[#71717A]">{t.roomLabel}</span>{' '}
            <span className="border border-[#18181B] bg-[#FDE047] px-2 py-0.5 font-mono text-sm font-black">
              {roomId}
            </span>
          </div>
        </div>

        <div className="border-2 border-ink bg-[#FDE047] px-3 py-1 font-mono text-sm font-black tabular-nums">
          {ui.timeLeft} <span>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>
        </div>

        {/* Live Scoreboard */}
        <div className="flex items-center gap-4 font-mono text-sm font-bold">
          {activeSnakes.map((s) => {
            const { fill, text } = getSnakeColors(s.name);
            return (
              <div
                key={s.id}
                className="border-2 border-ink px-3 py-1"
                style={{ backgroundColor: fill, color: text }}
              >
                {s.name}: {s.score} {ui.points} {s.isBot ? `[${ui.ai}]` : ''}
              </div>
            );
          })}
        </div>

        {!isSplit && (
          <div className="flex items-center gap-2 font-mono text-xs">
            <span className="font-bold">{t.controlsLabel}</span>
            <button
              onClick={switchKeys}
              className="border-2 border-[#18181B] bg-[#F4F4F0] px-2.5 py-1 font-bold shadow-[2px_2px_0px_#18181B]"
            >
              {controlLabel}
            </button>
          </div>
        )}
      </div>

      {isWaitingForInvite && (
        <Modal titleId="waiting-for-player" title={ui.waitingForPlayer}>
          <label className="mt-4 block font-mono text-xs font-bold">
            {ui.inviteUrl}
            <input
              readOnly
              value={inviteUrl}
              onFocus={(event) => event.currentTarget.select()}
              className="mt-1 block w-full border-2 border-ink bg-paper px-3 py-2 font-mono text-xs font-normal"
            />
          </label>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={copyInviteUrl}
              className="border-2 border-ink bg-boost px-3 py-2 font-mono text-xs font-bold shadow-hard"
            >
              {t.copyInvite}
            </button>
            <button
              type="button"
              onClick={openInvitedPlayer}
              className="border-2 border-ink bg-[#FDE047] px-3 py-2 font-mono text-xs font-bold shadow-hard"
            >
              {otherSide === 'left' ? ui.openLeft : otherSide === 'right' ? ui.openRight : t.openSecondWindow}
            </button>
            <button type="button" onClick={onExit} className="border-2 border-ink bg-paper px-3 py-2 font-mono text-xs font-bold shadow-hard">
              {t.lobbyBtn}
            </button>
          </div>
          {popupBlocked && <p role="alert" className="mt-3 text-sm">{ui.allowPopups}</p>}
          {inviteCopyStatus && (
            <p role="status" className="mt-3 text-sm">
              {inviteCopyStatus === 'copied' ? t.copiedInvite : ui.copyManually}
            </p>
          )}
        </Modal>
      )}

      {isReadyCheck && (
        <Modal titleId="rules-ready" title={t.rulesTitle}>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            <li>{t.rule1}</li>
            <li>{t.rule2}</li>
            <li>{t.rule3}</li>
          </ul>
          <div role="group" aria-label={t.controlsHeader} className="mt-4 border-2 border-[#18181B] bg-[#F4F4F0] p-3 font-mono text-xs">
            {isSplit ? (
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <strong className="min-w-24 text-[#2563EB]">{ui.p1Blue}</strong>
                  <ControlKeys scheme="WASD" boostKey="L-SHIFT" />
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <strong className="min-w-24 text-[#9A3412]">{ui.p2Orange}</strong>
                  <ControlKeys scheme="ARROWS" boostKey="R-SHIFT" />
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <ControlKeys
                  scheme={singleControlScheme}
                  boostKey={singleControlScheme === 'WASD' ? 'SHIFT' : 'SPACE'}
                  boostLabel={isPrivateInvite && singleControlScheme === 'WASD' ? ui.leftShift : undefined}
                />
                <button
                  type="button"
                  onClick={switchKeys}
                  className="border-2 border-ink bg-white px-2 py-1 font-bold shadow-[2px_2px_0px_#18181B] hover:bg-[#FEFCE8]"
                >
                  [ {t.switchKeysBtn} ]
                </button>
              </div>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              className="border-2 border-ink bg-boost px-4 py-2 font-mono text-sm font-bold shadow-hard disabled:opacity-50"
              disabled={readySent || !p1.connected || (isSplit && !p2.connected)}
              onClick={markReady}
            >
              {readySent ? t.waitingOtherReady : isSplit ? t.readyBothBtn : t.readyBtn}
            </button>
            <button
              type="button"
              className="border-2 border-ink bg-paper px-4 py-2 font-mono text-sm font-bold shadow-hard"
              onClick={onExit}
            >
              {t.lobbyBtn}
            </button>
          </div>
        </Modal>
      )}

      {/* Main Arena Stage */}
      <div
        className={`grid gap-6 ${
          isSplit
            ? 'lg:grid-cols-[minmax(0,1fr)_280px_minmax(0,1fr)]'
            : 'lg:grid-cols-[minmax(0,var(--canvas-size))_340px] lg:justify-center'
        }`}
      >
        {/* Left / Primary Socket Client */}
        <div className="flex min-w-0 flex-col items-center">
          <div
            className="mb-2 flex w-full max-w-[var(--canvas-size)] items-center justify-between border-2 border-ink px-3 py-1.5 font-mono text-xs font-bold"
            style={{ backgroundColor: localColors.fill, color: localColors.text }}
          >
            <span>{ui.client} {isPlayerTwo ? '2' : '1'} • {isSplit ? 'WASD + L-SHIFT' : controlLabel}</span>
            <span>{p1.connected ? ui.openSocket : ui.closedSocket}</span>
          </div>

          <GameCanvas
            current={p1.gameState}
            previous={p1.prevState}
            lastTickAt={p1.lastTickAt}
            size={canvasSize}
            waitingLabel={quickMatchWaitingLabel}
            waitingAction={isWaitingForQuickMatch && (
              <>
                <button
                  type="button"
                  onClick={playBotNow}
                  disabled={botRequest === 'requesting' || botRequest === 'requested' || botRequest === 'queue_closed'}
                  className="border-2 border-ink bg-boost px-3 py-2 text-xs font-bold shadow-[2px_2px_0px_#18181B] disabled:opacity-50"
                >
                  {botRequest === 'requesting' ? ui.requestingBot : t.playVsBotNow}
                </button>
                {botRequest === 'error' && <p role="alert" className="mt-2 text-xs">{ui.botRequestFailed}</p>}
              </>
            )}
          />

          {/* Network Telemetry & Chaos Lag Simulator */}
          <div className="mt-3 w-full max-w-[var(--canvas-size)] border-2 border-[#18181B] bg-white p-3 font-mono text-xs shadow-[3px_3px_0px_#18181B]">
            <div className="flex justify-between font-bold">
              <span>ID: {p1.socketId}</span>
              <span>RTT: {p1.pingMs}{ui.ms}</span>
              <span>{ui.tick}: #{p1.gameState?.tick ?? 0}</span>
            </div>
            <div className="mt-2.5 border-t border-[#E4E4E7] pt-2">
              <label className="flex items-center justify-between font-bold text-[#EA580C]">
                <span>{t.simulatedLag(p1Lag)}</span>
                <input
                  type="range"
                  min={0}
                  max={300}
                  step={25}
                  value={p1Lag}
                  onChange={(e) => setP1Lag(Number(e.target.value))}
                  className="w-36 accent-[#18181B]"
                />
              </label>
            </div>
          </div>
        </div>

        {/* Center Live WebSocket Packet Inspector */}
        <div
          className="flex min-w-0 flex-col border-2 border-[#18181B] bg-white shadow-[4px_4px_0px_#18181B]"
          style={{ height: canvasSize + 115 }}
        >
          <div className="border-b-2 border-ink bg-ink px-3 py-2 font-mono font-bold text-boost">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span>{t.packetStreamTitle}</span>
              <span className="border border-boost px-1.5 py-0.5 text-[10px]">{ui.sync}</span>
            </div>
            <div role="group" aria-label={ui.packetFilters} className="mt-2 inline-flex divide-x divide-boost border border-boost">
              {packetFilters.map((filter) => (
                <button
                  type="button"
                  key={filter}
                  aria-pressed={packetFilter === filter}
                  onClick={() => setPacketFilter(filter)}
                  className="px-2 py-0.5 text-[10px] aria-pressed:bg-boost aria-pressed:text-ink"
                >
                  {{ ALL: ui.allPackets, SERVER: ui.serverPackets, INPUT: ui.inputPackets }[filter]}
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 space-y-1.5 overflow-y-auto p-2.5 font-mono text-[11px]">
            {visiblePackets.length === 0 && (
              <div className="text-[#71717A]">
                {{ ALL: t.awaitingFrames, SERVER: ui.noServerPackets, INPUT: ui.noInputPackets }[packetFilter]}
              </div>
            )}
            {visiblePackets.map((pkt) => {
              const fromServer = isServerPacket(pkt);
              const toServer = pkt.type === 'INPUT' || pkt.type === 'READY';
              const route = fromServer
                ? `GO -> ${pkt.type === 'PONG' ? pkt.source : 'ALL'}`
                : toServer ? `${pkt.source} -> GO` : `${pkt.source} · LOCAL`;
              const color = fromServer
                ? 'bg-[#F7FEE7] border-l-4 border-l-[#84CC16]'
                : toServer
                  ? pkt.source === 'P2' ? 'bg-paper border-l-4 border-l-[#EA580C]' : 'bg-paper border-l-4 border-l-[#2563EB]'
                  : 'bg-paper';

              return (
                <div key={pkt.id} className={`border border-[#E4E4E7] px-2 py-1 leading-tight ${color}`}>
                  <div className="flex justify-between gap-2 text-[10px] text-[#71717A]">
                    <span className="font-bold text-ink">[{route}]</span>
                    <span>{pkt.ts}</span>
                  </div>
                  <div className="mt-0.5 break-words font-semibold text-ink">{pkt.summary}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Socket Client (Split-Screen Demo Only) */}
        {isSplit && (
          <div className="flex min-w-0 flex-col items-center">
            <div className="mb-2 flex w-full max-w-[var(--canvas-size)] items-center justify-between border-2 border-[#18181B] bg-[#EA580C] px-3 py-1.5 font-mono text-xs font-bold text-white">
              <span>{ui.client} 2 • {ui.arrowsRightShift}</span>
              <span>{p2.connected ? ui.openSocket : ui.closedSocket}</span>
            </div>

            <GameCanvas
              current={p2.gameState}
              previous={p2.prevState}
              lastTickAt={p2.lastTickAt}
              size={canvasSize}
            />

            <div className="mt-3 w-full max-w-[var(--canvas-size)] border-2 border-[#18181B] bg-white p-3 font-mono text-xs shadow-[3px_3px_0px_#18181B]">
              <div className="flex justify-between font-bold">
                <span>ID: {p2.socketId}</span>
                <span>RTT: {p2.pingMs}{ui.ms}</span>
                <span>{ui.tick}: #{p2.gameState?.tick ?? 0}</span>
              </div>
              <div className="mt-2.5 border-t border-[#E4E4E7] pt-2">
                <label className="flex items-center justify-between font-bold text-[#EA580C]">
                  <span>{t.simulatedLag(p2Lag)}</span>
                  <input
                    type="range"
                    min={0}
                    max={300}
                    step={25}
                    value={p2Lag}
                    onChange={(e) => setP2Lag(Number(e.target.value))}
                    className="w-36 accent-[#18181B]"
                  />
                </label>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Game Over Modal Overlay */}
      {gameOverData && (
        <div className="fixed inset-0 z-10 grid place-items-center bg-[#18181B]/50 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="match-complete"
            className="w-full max-w-md space-y-4 border-2 border-[#18181B] bg-white p-6 shadow-[4px_4px_0px_#18181B]"
          >
            <h2 id="match-complete" className="font-mono text-lg font-black">
              {t.matchComplete} • {gameOverData.reason === 'TIME_UP' ? ui.timeUp : gameOverData.reason}
            </h2>
            <p className="text-2xl font-black">
              {gameOverData.winnerId
                ? `${t.winnerPrefix} ${activeSnakes.find((s) => s.id === gameOverData.winnerId)?.name || gameOverData.winnerId}`
                : gameOverData.reason === 'HEAD_ON_DRAW' ? t.drawText : ui.draw}
            </p>
            <p className="text-sm">
              {gameOverData.analytics ? t.gameOverSub : ui.heatmapPending}
            </p>
            {gameOverData.replayId && (
              <button
                onClick={() => onOpenReplay(gameOverData.replayId)}
                className="w-full border-2 border-[#18181B] bg-[#84CC16] px-4 py-3 font-mono text-sm font-bold shadow-[4px_4px_0px_#18181B]"
              >
                {t.watchReplayBtn}
              </button>
            )}
            <button
              onClick={onExit}
              className="w-full border-2 border-[#18181B] bg-[#F4F4F0] px-4 py-3 font-mono text-sm font-bold"
            >
              {t.returnLobbyBtn}
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
