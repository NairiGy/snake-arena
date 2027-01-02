import { useEffect, useMemo, useState } from 'react';
import type { StateTickMsg } from '../types/game';
import { useResponsiveCanvasSize } from '../hooks/useResponsiveCanvasSize';
import { useLanguage } from '../i18n/LanguageContext';
import { GameCanvas } from './GameCanvas';
import { API_BASE } from '../serverUrls';
import {
  analyzeReplay, fetchJson, sampleUrl,
  type LeaderboardEntry, type ReplayData, type ReplayEvent, type ReplaySummary,
} from './replayData';
import { replayText } from './replayText';

interface ReplayViewerProps {
  initialReplayId?: string | null;
  onExit: () => void;
}

const button = 'border-2 border-ink bg-paper px-3 py-1.5 font-mono text-xs font-bold hover:bg-[#FEFCE8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50';
const panel = 'border-2 border-ink bg-white p-4 shadow-hard';
const pollLimit = 6;
const pollDelay = 2000;

function displayDate(date: string | undefined, lang: string): string | null {
  if (!date) return null;
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(parsed);
}

function matchTitle(match: ReplaySummary, unknown: string): string {
  return match.snakes?.length ? match.snakes.map(snake => snake.name).join(' vs ') : unknown;
}

function isReplay(data: ReplayData): boolean {
  return !!data && Array.isArray(data.frames)
    && data.frames.every(frame => Array.isArray(frame.snakes) && Array.isArray(frame.food));
}

export function ReplayViewer({ initialReplayId, onExit }: ReplayViewerProps) {
  const { lang, t, ui } = useLanguage();
  const copy = replayText[lang];
  const canvasSize = useResponsiveCanvasSize(false);
  const [list, setList] = useState<ReplaySummary[]>([]);
  const [listStatus, setListStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [board, setBoard] = useState<LeaderboardEntry[]>([]);
  const [boardStatus, setBoardStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [selectedId, setSelectedId] = useState<string | null>(initialReplayId || null);
  const [data, setData] = useState<ReplayData | null>(null);
  const [detailStatus, setDetailStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [pollExhausted, setPollExhausted] = useState(false);
  const [listRevision, setListRevision] = useState(0);
  const [boardRevision, setBoardRevision] = useState(0);
  const [detailRevision, setDetailRevision] = useState(0);
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [mapPlayer, setMapPlayer] = useState('all');
  const [eventLimit, setEventLimit] = useState(30);

  useEffect(() => {
    const controller = new AbortController();
    setListStatus('loading');
    void fetchJson<ReplaySummary[]>(`${API_BASE}/api/replays`, controller.signal)
      .then(result => {
        if (!Array.isArray(result)) throw new Error('Invalid replay list');
        const sorted = [...result].filter(item => item && typeof item.replayId === 'string' && item.replayId !== 'sample')
          .sort((a, b) => (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0));
        setList(sorted);
        setListStatus('ready');
        setSelectedId(current => current || sorted[0]?.replayId || 'sample');
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setListStatus('error');
        setSelectedId(current => current || 'sample');
      });
    return () => controller.abort();
  }, [listRevision]);

  useEffect(() => {
    const controller = new AbortController();
    setBoardStatus('loading');
    void fetchJson<LeaderboardEntry[]>(`${API_BASE}/api/leaderboard`, controller.signal)
      .then(result => {
        if (!Array.isArray(result)) throw new Error('Invalid leaderboard');
        setBoard(result);
        setBoardStatus('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setBoardStatus('error');
      });
    return () => controller.abort();
  }, [boardRevision]);

  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let attempts = 0;
    setData(null);
    setDetailStatus('loading');
    setPollExhausted(false);
    setFrameIdx(0);
    setPlaying(true);
    setMapPlayer('all');
    setEventLimit(30);
    const url = selectedId === 'sample' ? sampleUrl() : `${API_BASE}/api/replays/${encodeURIComponent(selectedId)}`;

    const load = async () => {
      try {
        const result = await fetchJson<ReplayData>(url, controller.signal);
        if (!isReplay(result)) throw new Error('Invalid replay');
        if (controller.signal.aborted) return;
        setData(result);
        setDetailStatus('ready');
        const pending = result.analyticsStatus === 'pending'
          || (!result.analyticsStatus && !result.analytics && selectedId !== 'sample');
        if (pending && selectedId !== 'sample') {
          if (attempts < pollLimit) {
            attempts++;
            timer = setTimeout(() => { void load(); }, pollDelay);
          } else {
            setPollExhausted(true);
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          // A failed refresh should leave already displayed frames usable.
          setDetailStatus(current => current === 'ready' ? 'ready' : 'error');
          setPollExhausted(true);
        }
      }
    };
    void load();
    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [selectedId, detailRevision]);

  const frames = data?.frames ?? [];
  const analysis = useMemo(() => data ? analyzeReplay(data) : { players: [], events: [] }, [data]);

  useEffect(() => {
    if (!playing || !frames.length) return;
    const interval = setInterval(() => {
      setFrameIdx(index => Math.min(index + 1, frames.length - 1));
    }, 100 / speed);
    return () => clearInterval(interval);
  }, [playing, frames.length, speed]);

  useEffect(() => {
    if (playing && frames.length > 0 && frameIdx >= frames.length - 1) setPlaying(false);
  }, [playing, frameIdx, frames.length]);

  const activeFrame = frames[frameIdx];
  const tickMsg: StateTickMsg | null = activeFrame ? {
    type: 'STATE_TICK', tick: activeFrame.tick, status: 'PLAYING',
    remainingSecs: Math.max(0, Math.floor((600 - activeFrame.tick) / 10)),
    snakes: activeFrame.snakes, food: activeFrame.food, events: activeFrame.events ?? [],
  } : null;
  const playerMap = analysis.players.find(player => player.id === mapPlayer)?.heatmap;
  const heatmap = mapPlayer === 'all' ? data?.analytics?.heatmap : playerMap;
  const pending = data && (data.analyticsStatus === 'pending' || (!data.analyticsStatus && !data.analytics && selectedId !== 'sample'));
  const nameById = new Map(analysis.players.map(player => [player.id, player.name]));

  function seekEvent(event: ReplayEvent) {
    const index = frames.findIndex(frame => frame.tick === event.tick);
    if (index >= 0) {
      setFrameIdx(index);
      setPlaying(false);
    }
  }

  return (
    <div className="mx-auto max-w-[1320px] px-4 py-6">
      <div className={`${panel} mb-6 flex flex-wrap items-center justify-between gap-3`}>
        <button type="button" className={button} onClick={onExit}>{ui.replayBack}</button>
        <h1 className="font-mono text-lg font-black">{t.replaysHeader}</h1>
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[240px_minmax(0,1fr)_260px]">
        <aside className={panel} aria-label={copy.matches}>
          <h2 className="mb-3 border-b-2 border-ink pb-2 font-mono text-sm font-black">{copy.matches}</h2>
          {listStatus === 'loading' && <p role="status">{copy.loading}</p>}
          {listStatus === 'error' && <div role="alert" className="mb-3 text-sm">
            <p>{copy.loadError}</p><button className={button} onClick={() => setListRevision(n => n + 1)}>{copy.retry}</button>
          </div>}
          <div className="max-h-[460px] space-y-2 overflow-y-auto">
            {list.map(match => (
              <button key={match.replayId} type="button" aria-pressed={selectedId === match.replayId}
                className={`w-full border-2 border-ink p-2 text-left text-sm ${selectedId === match.replayId ? 'bg-[#FDE047]' : 'bg-paper'}`}
                onClick={() => setSelectedId(match.replayId)}>
                <span className="block break-words font-bold">{matchTitle(match, copy.unknown)}</span>
                {match.snakes?.length ? <span className="block font-mono text-xs">{match.snakes.map(s => s.score).join(' — ')}</span> : null}
                <span className="block text-xs text-[#52525B]">{displayDate(match.createdAt, lang)} · {match.totalTicks / 10} {copy.duration}</span>
              </button>
            ))}
            <button type="button" aria-pressed={selectedId === 'sample'} onClick={() => setSelectedId('sample')}
              className={`w-full border-2 border-ink p-2 text-left text-sm ${selectedId === 'sample' ? 'bg-[#FDE047]' : 'bg-paper'}`}>
              <span className="block font-bold">{copy.sample}</span>
              <span className="text-xs text-[#52525B]">{copy.sampleNote}</span>
            </button>
          </div>
        </aside>

        <section className="order-first min-w-0 space-y-4 xl:order-none" aria-label={t.replaysHeader}>
          {detailStatus === 'loading' && <p role="status">{copy.loading}</p>}
          {detailStatus === 'error' && <div role="alert" className={panel}>
            <p>{copy.detailError}</p>
            <button className={button} onClick={() => setDetailRevision(n => n + 1)}>{copy.retry}</button>
          </div>}
          {detailStatus === 'ready' && !frames.length && <p role="status">{copy.noFrames}</p>}
          {data && frames.length > 0 && <>
            <div className="flex flex-col items-center">
              <GameCanvas current={tickMsg} previous={null} lastTickAt={0} heatmap={heatmap}
                showHeatmap={showHeatmap} size={canvasSize} />
              <div className={` ${panel} mt-4 w-full`} style={{ maxWidth: canvasSize }}>
                <div className="flex flex-wrap items-center gap-2">
                  <button className={button} type="button" onClick={() => {
                    if (!playing && frameIdx >= frames.length - 1) setFrameIdx(0);
                    setPlaying(value => !value);
                  }}>{playing ? ui.pause : ui.play}</button>
                  <button className={button} type="button" onClick={() => setSpeed(s => s === 1 ? 2 : 1)}>{ui.speed}: {speed}X</button>
                  <button className={button} type="button" aria-pressed={showHeatmap} onClick={() => setShowHeatmap(h => !h)}>
                    {showHeatmap ? t.heatmapOn : t.heatmapOff}
                  </button>
                </div>
                <input type="range" min={0} max={frames.length - 1} value={frameIdx} aria-label={ui.replayPosition}
                  onChange={event => { setPlaying(false); setFrameIdx(Number(event.target.value)); }}
                  className="mt-3 w-full accent-[#18181B]" />
                <p className="font-mono text-xs font-bold">{ui.tick}: {activeFrame?.tick ?? 0} / {frames.length}</p>
              </div>
            </div>
            <div className={panel}>
              <h2 className="font-mono text-sm font-black">{copy.heatmap}</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {[{ id: 'all', name: copy.all }, ...analysis.players].map(player =>
                  <button key={player.id} type="button" className={button + " aria-pressed:bg-boost"} aria-pressed={mapPlayer === player.id}
                    onClick={() => { setMapPlayer(player.id); setShowHeatmap(true); }}>{player.name}</button>
                )}
              </div>
              {showHeatmap && heatmap && <div className="mt-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="h-3 w-5 border border-ink bg-[#FEF08A]" />{copy.low}
                  <span className="h-3 w-5 border border-ink bg-[#EA580C]" />{copy.high}
                </div>
                <p className="mt-1 text-[#52525B]">{copy.legend}</p>
              </div>}
              {showHeatmap && mapPlayer === 'all' && !heatmap && <div className="mt-3 text-sm" role="status">
                <p>{pending && !pollExhausted ? copy.heatmapPending : pollExhausted ? copy.heatmapTimeout : copy.heatmapFailed}</p>
                {pollExhausted && <button className={button} onClick={() => setDetailRevision(n => n + 1)}>{copy.refresh}</button>}
              </div>}
            </div>
            <div className={panel}>
              <h2 className="font-mono text-sm font-black">{copy.stats}</h2>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {analysis.players.map(player => <div key={player.id} className="border border-ink bg-paper p-3">
                  <h3 className="font-bold">{player.name}{player.isBot ? ` · ${copy.bot}` : ''}</h3>
                  <dl className="mt-2 grid gap-1 text-sm">
                    {[[copy.points, player.score], [copy.food, player.food], [copy.collisions, player.collisions],
                      [copy.boost, player.boostTicks], [copy.inputs, player.inputs]].map(([label, value]) =>
                      <div key={label} className="flex justify-between gap-2"><dt>{label}</dt><dd className="font-bold">{value}</dd></div>)}
                  </dl>
                </div>)}
              </div>
            </div>
            <div className={panel}>
              <h2 className="font-mono text-sm font-black">{copy.timeline}</h2>
              {!analysis.events.length && <p className="mt-2 text-sm">{copy.noEvents}</p>}
              <ol className="mt-2 space-y-1">
                {analysis.events.slice(0, eventLimit).map((event, index) => {
                  const action = event.kind === 'EAT' ? copy.ate : event.kind === 'STUNNED' ? copy.stunned : copy.boosted;
                  return <li key={`${event.tick}-${event.playerId}-${event.kind}-${index}`}>
                    <button type="button" className={`${button} w-full text-left`} title={copy.jump}
                      onClick={() => seekEvent(event)} aria-current={activeFrame?.tick === event.tick ? 'true' : undefined}>
                      {ui.tick} {event.tick} · {nameById.get(event.playerId) ?? event.playerId} {action}
                    </button>
                  </li>;
                })}
              </ol>
              {analysis.events.length > eventLimit && <button type="button" className={`${button} mt-2`}
                onClick={() => setEventLimit(n => n + 30)}>{copy.more}</button>}
            </div>
          </>}
        </section>

        <aside className={panel} aria-label={copy.leaderboard}>
          <h2 className="mb-3 border-b-2 border-ink pb-2 font-mono text-sm font-black">{t.leaderboardTitle}</h2>
          {boardStatus === 'loading' && <p role="status">{copy.loading}</p>}
          {boardStatus === 'error' && <div role="alert"><p>{copy.boardError}</p>
            <button className={button} onClick={() => setBoardRevision(n => n + 1)}>{copy.retry}</button></div>}
          {boardStatus === 'ready' && !board.length && <p className="text-sm">{t.playToRank}</p>}
          <ol className="space-y-2">
            {board.map((entry, index) => <li key={String(entry.isBot) + entry.name}
              className="flex flex-wrap justify-between gap-1 border border-ink bg-paper px-2 py-1.5 font-mono text-xs">
              <span className="font-bold">#{index + 1} {entry.name}</span>
              <span className="font-black text-[#2563EB]">{entry.wins}{ui.wins} / {entry.points}{ui.rankPoints}</span>
            </li>)}
          </ol>
        </aside>
      </div>
    </div>
  );
}
