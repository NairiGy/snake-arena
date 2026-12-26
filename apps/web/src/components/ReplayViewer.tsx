import { useEffect, useState } from 'react';
import { StateTickMsg } from '../types/game';
import { useResponsiveCanvasSize } from '../hooks/useResponsiveCanvasSize';
import { useLanguage } from '../i18n/LanguageContext';
import { GameCanvas } from './GameCanvas';

const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8080';

interface ReplayViewerProps {
  initialReplayId?: string | null;
  onExit: () => void;
}

interface ReplaySummary {
  replayId: string;
  createdAt?: string;
  totalTicks: number;
  reason: string;
}

export function ReplayViewer({ initialReplayId, onExit }: ReplayViewerProps) {
  const { t, ui } = useLanguage();
  const canvasSize = useResponsiveCanvasSize(false);
  const [replayList, setReplayList] = useState<ReplaySummary[]>([]);
  const [leaderboard, setLeaderboard] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialReplayId || null);
  const [replayData, setReplayData] = useState<any | null>(null);

  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState<1 | 2>(1);
  const [showHeatmap, setShowHeatmap] = useState(true);

  useEffect(() => {
    fetch(`${API_BASE}/api/replays`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          const sorted = [...data].sort((a: ReplaySummary, b: ReplaySummary) =>
            (Date.parse(b.createdAt ?? '') || 0) - (Date.parse(a.createdAt ?? '') || 0),
          );
          setReplayList(sorted);
          if (!selectedId && sorted.length > 0) {
            setSelectedId(sorted[0].replayId);
          }
        }
      })
      .catch(() => {});

    fetch(`${API_BASE}/api/leaderboard`)
      .then((r) => r.json())
      .then((data) => Array.isArray(data) && setLeaderboard(data))
      .catch(() => {});
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId) return;
    fetch(`${API_BASE}/api/replays/${selectedId}`)
      .then((r) => r.json())
      .then((data) => {
        setReplayData(data);
        setFrameIdx(0);
        setPlaying(true);
      })
      .catch(() => {});
  }, [selectedId]);

  useEffect(() => {
    if (!playing || !replayData?.frames?.length) return;
    const interval = setInterval(() => {
      setFrameIdx((prev) => {
        if (prev + 1 >= replayData.frames.length) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 100 / speed);
    return () => clearInterval(interval);
  }, [playing, replayData, speed]);

  const frames = replayData?.frames || [];
  const activeFrame = frames[frameIdx];

  const tickMsg: StateTickMsg | null = activeFrame
    ? {
        type: 'STATE_TICK',
        tick: activeFrame.tick,
        status: 'PLAYING',
        remainingSecs: Math.max(0, Math.floor((600 - activeFrame.tick) / 10)),
        snakes: activeFrame.snakes || [],
        food: activeFrame.food || [],
        events: [],
      }
    : null;

  return (
    <div className="mx-auto max-w-[1200px] px-4 py-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-2 border-[#18181B] bg-white p-4 shadow-[4px_4px_0px_#18181B]">
        <button
          onClick={onExit}
          className="border-2 border-[#18181B] bg-[#F4F4F0] px-3 py-1.5 font-mono text-xs font-bold hover:bg-[#E4E4E7]"
        >
          {ui.replayBack}
        </button>
        <h1 className="font-mono text-lg font-black">{t.replaysHeader}</h1>
        <div className="hidden w-24 sm:block" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[260px_minmax(0,1fr)_260px]">
        {/* Left: Saved Replays List */}
        <div className="border-2 border-[#18181B] bg-white p-4 shadow-[4px_4px_0px_#18181B]">
          <h2 className="mb-3 border-b-2 border-[#18181B] pb-2 font-mono text-xs font-black">
            {t.recordedMatches(replayList.length)}
          </h2>
          <div className="max-h-[580px] space-y-2 overflow-y-auto pr-1">
            {replayList.length === 0 && (
              <p className="font-mono text-xs text-[#71717A]">{t.noMatches}</p>
            )}
            {replayList.map((rep) => (
              <button
                key={rep.replayId}
                onClick={() => setSelectedId(rep.replayId)}
                className={`w-full border-2 border-[#18181B] p-2.5 text-left font-mono text-xs ${
                  selectedId === rep.replayId ? 'bg-[#FDE047] font-bold' : 'bg-[#F4F4F0]'
                }`}
              >
                <div>ID: {rep.replayId}</div>
                <div className="text-[10px] text-[#52525B]">
                  {rep.totalTicks} {ui.replayTicks} • {rep.reason === 'TIME_UP' ? ui.timeUp : rep.reason}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Center: Canvas Replay Player */}
        <div className="flex min-w-0 flex-col items-center">
          <GameCanvas
            current={tickMsg}
            previous={null}
            lastTickAt={0}
            heatmap={replayData?.analytics?.heatmap}
            showHeatmap={showHeatmap}
            size={canvasSize}
          />

          <div className="mt-4 w-full border-2 border-[#18181B] bg-white p-3 font-mono text-xs shadow-[4px_4px_0px_#18181B]" style={{ maxWidth: canvasSize }}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                onClick={() => setPlaying((p) => !p)}
                className="border-2 border-[#18181B] bg-[#2563EB] px-3 py-1 font-bold text-white"
              >
                {playing ? ui.pause : ui.play}
              </button>
              <button
                onClick={() => setSpeed((s) => (s === 1 ? 2 : 1))}
                className="border-2 border-[#18181B] bg-[#F4F4F0] px-2.5 py-1 font-bold"
              >
                {ui.speed}: {speed}X
              </button>
              <button
                onClick={() => setShowHeatmap((h) => !h)}
                className={`border-2 border-[#18181B] px-2.5 py-1 font-bold ${
                  showHeatmap ? 'bg-[#EA580C] text-white' : 'bg-[#F4F4F0]'
                }`}
              >
                {showHeatmap ? t.heatmapOn : t.heatmapOff}
              </button>
            </div>

            <div className="mt-3">
              <input
                type="range"
                aria-label={ui.replayPosition}
                min={0}
                max={Math.max(0, frames.length - 1)}
                value={frameIdx}
                onChange={(e) => {
                  setPlaying(false);
                  setFrameIdx(Number(e.target.value));
                }}
                className="w-full accent-[#18181B]"
              />
              <div className="mt-1 flex justify-between text-[11px] font-bold">
                <span>
                  {ui.tick}: {activeFrame?.tick ?? 0} / {frames.length}
                </span>
                <span>
                  {replayData?.analytics
                    ? `${ui.totalInputs}: ${replayData.analytics.totalInputs}`
                    : ui.noHeatmap}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Global Leaderboard */}
        <div className="border-2 border-[#18181B] bg-white p-4 shadow-[4px_4px_0px_#18181B]">
          <h2 className="mb-3 border-b-2 border-[#18181B] pb-2 font-mono text-xs font-black">
            {t.leaderboardTitle}
          </h2>
          <div className="space-y-2 font-mono text-xs">
            {leaderboard.length === 0 && (
              <p className="text-[#71717A]">{t.playToRank}</p>
            )}
            {leaderboard.map((entry, i) => (
              <div
                key={entry.name}
                className="flex items-center justify-between border border-[#18181B] bg-[#F4F4F0] px-2.5 py-1.5"
              >
                <span className="font-bold">
                  #{i + 1} {entry.name}
                </span>
                <span className="font-black text-[#2563EB]">
                  {entry.wins}{ui.wins} / {entry.points}{ui.rankPoints}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
