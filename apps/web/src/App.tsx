import { useEffect, useState } from 'react';
import { ArchitectureModal } from './components/ArchitectureModal';
import { Arena } from './components/Arena';
import { Lobby } from './components/Lobby';
import { Modal } from './components/Modal';
import { ReplayViewer } from './components/ReplayViewer';
import { ServerStatusBadge } from './components/ServerStatusBadge';
import { useLanguage } from './i18n/LanguageContext';
import type { PlayerWindowSide } from './invite';
import type { ControlScheme, GameMode } from './types/game';
import { createGameRoom, type BotDifficulty } from './createGameRoom';

type View =
  | { name: 'LOBBY' }
  | { name: 'ARENA'; roomId: string; mode: GameMode; playerName: string; controls?: ControlScheme; windowSide?: PlayerWindowSide; difficulty?: BotDifficulty }
  | { name: 'REPLAYS'; replayId?: string | null };

type InfoPanel = 'about' | 'architecture';

const infoButtonClass = 'border-2 border-ink bg-paper px-2.5 py-1 font-mono text-xs font-bold shadow-hard hover:bg-[#FEFCE8]';

function getInitialView(): View {
  const params = new URLSearchParams(window.location.search);
  const roomId = params.get('room')?.trim();
  if (!roomId) return { name: 'LOBBY' };
  const controls = params.get('controls');
  const windowSide = params.get('window');
  return {
    name: 'ARENA',
    mode: 'pvp_invite',
    roomId,
    playerName: params.get('player')?.trim() || 'Player_2',
    controls: controls === 'WASD' || controls === 'ARROWS' ? controls : undefined,
    windowSide: windowSide === 'left' || windowSide === 'right' ? windowSide : undefined,
  };
}

export function App() {
  const { lang, setLang, t, ui } = useLanguage();
  const [view, setView] = useState<View>(getInitialView);
  const [infoPanel, setInfoPanel] = useState<InfoPanel | null>(null);

  useEffect(() => {
    if (view.name !== 'ARENA' || !view.windowSide || typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(`snake_rematch_${view.roomId}`);
    channel.onmessage = ({ data }: MessageEvent<unknown>) => {
      if (!data || typeof data !== 'object' || !('roomId' in data) ||
          typeof data.roomId !== 'string' || !/^[a-z0-9_-]+$/i.test(data.roomId)) return;
      setView({ ...view, roomId: data.roomId });
    };
    return () => channel.close();
  }, [view]);

  const rematch = async (): Promise<boolean> => {
    if (view.name !== 'ARENA') return false;
    // Private opponents use the new invite URL. Quick Match rejoins the queue.
    const mode = view.mode;
    try {
      const { roomId, matched } = await createGameRoom(mode, view.difficulty);
      if (view.windowSide && typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel(`snake_rematch_${view.roomId}`);
        channel.postMessage({ roomId });
        channel.close();
      }
      setView(current => {
        if (current !== view) return current;
        if (mode !== 'quick_match') return { ...view, roomId };
        const second = matched === 'human';
        return { ...view, roomId, playerName: second ? 'Player_2' : 'Player_1', controls: second ? 'ARROWS' : 'WASD' };
      });
      return true;
    } catch {
      return false;
    }
  };

  useEffect(() => {
    const url = new URL(window.location.href);
    if (view.name === 'ARENA' && view.mode === 'pvp_invite') {
      url.searchParams.set('room', view.roomId);
      url.searchParams.set('player', view.playerName);
    } else {
      url.searchParams.delete('room');
      url.searchParams.delete('player');
    }
    if (view.name === 'ARENA' && view.mode === 'pvp_invite' && view.controls) {
      url.searchParams.set('controls', view.controls);
    } else {
      url.searchParams.delete('controls');
    }
    if (view.name === 'ARENA' && view.mode === 'pvp_invite' && view.windowSide) {
      url.searchParams.set('window', view.windowSide);
    } else {
      url.searchParams.delete('window');
    }
    if (url.href !== window.location.href) {
      window.history.replaceState(window.history.state, '', url);
    }
  }, [view]);

  return (
    <div className="min-h-screen bg-[#F4F4F0] text-[#18181B]">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-3">
        {lang === 'ru' ? 'К основному содержимому' : 'Skip to main content'}
      </a>
      {/* Top Telemetry Bar */}
      <header className="border-b-2 border-[#18181B] bg-white px-3 py-3 sm:px-4">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label={lang === 'ru' ? 'Snake Arena — лобби' : 'Snake Arena home'}
              onClick={() => setView({ name: 'LOBBY' })}
              className="border-2 border-[#18181B] bg-[#18181B] px-3 py-1 font-mono text-sm font-black text-[#84CC16]"
            >
              SNAKE ARENA
            </button>
            <button
              type="button"
              className={infoButtonClass}
              onClick={() => setView({ name: 'REPLAYS', replayId: null })}
            >
              {t.replays}
            </button>
          </div>
          <nav aria-label={lang === 'ru' ? 'Навигация' : 'Navigation'} className="flex flex-wrap items-center gap-2 sm:ml-auto sm:justify-end sm:gap-3">
            <button type="button" className={infoButtonClass} onClick={() => setInfoPanel('about')}>
              {t.about}
            </button>
            <button type="button" className={infoButtonClass} onClick={() => setInfoPanel('architecture')}>
              {t.architecture}
            </button>
            <div role="group" aria-label={ui.language} className="inline-flex divide-x-2 divide-ink border-2 border-ink bg-paper font-mono text-xs font-bold shadow-hard">
              {(['en', 'ru'] as const).map((option) => (
                <button
                  type="button"
                  key={option}
                  aria-pressed={lang === option}
                  onClick={() => setLang(option)}
                  className="px-2 py-1 hover:bg-[#FEFCE8] aria-pressed:bg-ink aria-pressed:text-boost"
                >
                  {option.toUpperCase()}
                </button>
              ))}
            </div>
            <ServerStatusBadge />
          </nav>
        </div>
      </header>

      <main id="main-content">
        {view.name === 'LOBBY' && (
          <Lobby
            onSampleReplay={() => setView({ name: 'REPLAYS', replayId: 'sample' })}
            onStartRoom={(roomId, mode, playerName = 'Player_1', controls, difficulty) => {
              setView({ name: 'ARENA', roomId, mode, playerName, controls, difficulty });
            }}
          />
        )}

        {view.name === 'ARENA' && (
          <Arena
            key={view.roomId}
            roomId={view.roomId}
            mode={view.mode}
            playerName={view.playerName}
            initialControlScheme={view.controls}
            windowSide={view.windowSide}
            onExit={() => setView({ name: 'LOBBY' })}
            onOpenReplay={(replayId) => setView({ name: 'REPLAYS', replayId })}
            onRematch={rematch}
          />
        )}

        {view.name === 'REPLAYS' && (
          <ReplayViewer
            initialReplayId={view.replayId}
            onExit={() => setView({ name: 'LOBBY' })}
          />
        )}
      </main>

      <ArchitectureModal open={infoPanel === 'architecture'} onClose={() => setInfoPanel(null)} />

      {infoPanel === 'about' && (
        <Modal titleId="demo-info-title" title={t.aboutTitle} onDismiss={() => setInfoPanel(null)}>
          <div className="mt-4 space-y-4 text-sm leading-relaxed">
            <p className="border-2 border-ink bg-[#FEFCE8] p-3 shadow-hard">
              {t.aboutPitch}
            </p>
            <section aria-labelledby="demo-how-to-test" className="border-2 border-ink bg-paper p-3">
              <h3 id="demo-how-to-test" className="font-mono text-xs font-black uppercase">{t.howToTestTitle}</h3>
              <ul className="mt-2 list-disc space-y-2 pl-4">
                <li>{t.testWay1}</li>
                <li>{t.testWay2}</li>
                <li>{t.testWay3}</li>
              </ul>
            </section>
            <ul aria-label={ui.techStack} className="flex flex-wrap gap-2 font-mono text-[11px] font-bold">
              {['Go 1.22', 'Python 3.12', 'FastAPI', 'NumPy', 'WebSockets', 'React Canvas', 'SQLite'].map((tech) => (
                <li key={tech} className="border-2 border-ink bg-boost px-2 py-0.5">{tech}</li>
              ))}
            </ul>
          </div>
        </Modal>
      )}
    </div>
  );
}

export default App;
