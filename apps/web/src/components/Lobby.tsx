import { useState, type FormEvent } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { lobbyText } from '../i18n/lobbyText';
import type { Lang } from '../i18n/translations';
import { getPlayerWindowUrl, openPlayerWindow } from '../invite';
import { createGameRoom, type BotDifficulty } from '../createGameRoom';
import type { ControlScheme, GameMode } from '../types/game';

function reserveSideBySideWindows() {
  return [openPlayerWindow('left'), openPlayerWindow('right')] as const;
}

export function launchDualPositionedWindows(roomId: string, lang: Lang, windows = reserveSideBySideWindows()) {
  const [first, second] = windows;
  if (first && !first.closed) first.location.replace(getPlayerWindowUrl(roomId, 'left', lang));
  if (second && !second.closed) second.location.replace(getPlayerWindowUrl(roomId, 'right', lang));
  return {
    firstOpened: first?.closed === false,
    secondOpened: second?.closed === false,
  };
}

interface LobbyProps {
  onStartRoom: (roomId: string, mode: GameMode, playerName?: string, controls?: ControlScheme, difficulty?: BotDifficulty) => void;
  onSampleReplay: () => void;
}

const card = 'flex flex-col border-2 border-ink p-5 shadow-hard sm:p-6';
const button = 'border-2 border-ink px-4 py-3 font-mono text-sm font-bold shadow-hard transition-transform hover:-translate-x-0.5 hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 disabled:cursor-not-allowed disabled:opacity-50';

export function Lobby({ onStartRoom, onSampleReplay }: LobbyProps) {
  const { lang, t, ui } = useLanguage();
  const l = lobbyText(lang);
  const [loadingMode, setLoadingMode] = useState<GameMode | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [difficulty, setDifficulty] = useState<BotDifficulty>('normal');
  const [roomError, setRoomError] = useState<string | null>(null);

  const createRoom = async (
    mode: GameMode,
    onCreated?: (roomId: string) => void,
    onFailure?: () => void,
  ) => {
    setLoadingMode(mode);
    setRoomError(null);
    try {
      const { roomId, matched } = await createGameRoom(mode, difficulty);
      if (onCreated) onCreated(roomId);
      else if (mode === 'quick_match' && matched === 'human') {
        onStartRoom(roomId, mode, 'Player_2', 'ARROWS', difficulty);
      } else {
        onStartRoom(roomId, mode, 'Player_1', undefined, difficulty);
      }
    } catch {
      onFailure?.();
      setRoomError(l.requestError);
    } finally {
      setLoadingMode(null);
    }
  };

  const launchSideBySideWindow = () => {
    const windows = reserveSideBySideWindows();
    if (windows.every((popup) => !popup)) {
      setRoomError(ui.allowPopups);
      return;
    }
    void createRoom('pvp_invite', (roomId) => {
      const { firstOpened, secondOpened } = launchDualPositionedWindows(roomId, lang, windows);
      if (firstOpened && secondOpened) return;
      setRoomError(firstOpened ? ui.rightPopupHint : secondOpened ? ui.leftPopupHint : ui.popupsClosed);
    }, () => windows.forEach((popup) => popup?.close()));
  };

  const handleJoinSubmit = (event: FormEvent) => {
    event.preventDefault();
    const cleaned = joinCode.trim().toLowerCase();
    if (cleaned) onStartRoom(cleaned, 'pvp_invite', 'Player_2');
  };

  const busy = loadingMode !== null;
  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:py-10">
      <section className="relative mb-6 border-2 border-ink bg-white p-5 shadow-hard sm:p-8 lg:pr-64">
        <svg aria-hidden="true" viewBox="0 0 180 108" className="absolute right-8 top-1/2 hidden w-48 -translate-y-1/2 lg:block">
          <defs>
            <pattern id="cells" width="18" height="18" patternUnits="userSpaceOnUse">
              <path d="M18 0H0V18" fill="none" stroke="#d4d4d8" />
            </pattern>
          </defs>
          <rect width="180" height="108" fill="url(#cells)" />
          <path d="M9 81H45V27H99" stroke="#2563eb" strokeWidth="16" strokeDasharray="16 2" strokeDashoffset="8" fill="none" />
          <path d="M171 27H153V81H99" stroke="#ea580c" strokeWidth="16" strokeDasharray="16 2" strokeDashoffset="8" fill="none" />
          <rect x="91" y="19" width="16" height="16" fill="#18181b" stroke="#2563eb" strokeWidth="2" />
          <rect x="91" y="73" width="16" height="16" fill="#18181b" stroke="#ea580c" strokeWidth="2" />
          <rect x="111" y="39" width="12" height="12" fill="#84cc16" stroke="#18181b" strokeWidth="2" />
        </svg>
        <p className="font-mono text-xs font-bold tracking-widest text-[#52525B]">{l.eyebrow}</p>
        <h1 className="mt-1 text-4xl font-black tracking-tight sm:text-5xl">{l.title}</h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#3F3F46]">{l.pitch}</p>
      </section>

      {roomError && <p role="alert" className="mb-4 border-2 border-ink bg-[#FEFCE8] p-3 text-sm">{roomError}</p>}
      <p className="mb-4 border-l-4 border-ink bg-[#FEFCE8] p-3 text-sm md:hidden">{l.mobileHint}</p>
      <div className="grid gap-5 md:grid-cols-2">
        <section className={`${card} hidden bg-[#FEFCE8] md:flex`}>
          <h2 className="text-2xl font-black">{l.botHeading}</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#3F3F46]">{l.botIntro}</p>
          <label className="mt-4 flex flex-wrap items-center gap-2 font-mono text-xs font-bold">
            {l.difficulty}
            <select value={difficulty} onChange={(event) => setDifficulty(event.target.value as BotDifficulty)}
              className="border-2 border-ink bg-white px-2 py-1">
              {(['easy', 'normal', 'hard'] as const).map((level) => <option key={level} value={level}>{l[level]}</option>)}
            </select>
          </label>
          <button type="button" disabled={busy} onClick={() => void createRoom('bot')}
            className={`${button} mt-5 bg-boost`}>
            {loadingMode === 'bot' ? l.opening : l.botAction}
          </button>
        </section>

        <section className={`${card} hidden bg-white md:flex`}>
          <h2 className="text-2xl font-black">{l.networkHeading}</h2>
          <p className="mt-2 flex-1 text-sm leading-relaxed text-[#3F3F46]">{l.networkIntro}</p>
          <button type="button" disabled={busy} onClick={() => void createRoom('split_demo')}
            className={`${button} mt-5 bg-[#2563EB] text-white`}>
            {loadingMode === 'split_demo' ? l.opening : l.networkAction}
          </button>
        </section>

        <section className={`${card} order-first bg-white md:order-none`}>
          <h2 className="text-2xl font-black">{l.replayHeading}</h2>
          <p className="mt-2 flex-1 text-sm leading-relaxed text-[#3F3F46]">{l.replayIntro}</p>
          <button type="button" onClick={onSampleReplay} className={`${button} mt-5 bg-[#FDE047]`}>
            {l.replayAction}
          </button>
        </section>

        <section className={`${card} hidden bg-white md:flex`}>
          <h2 className="text-2xl font-black">{l.otherHeading}</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#3F3F46]">{t.quickDesc}</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" disabled={busy} onClick={() => void createRoom('quick_match')}
              className={`${button} bg-ink text-white`}>
              {loadingMode === 'quick_match' ? t.searchingBtn : l.quickAction}
            </button>
            <button type="button" disabled={busy} onClick={() => void createRoom('pvp_invite')}
              className={`${button} bg-paper`}>{l.inviteAction}</button>
          </div>
          <form onSubmit={handleJoinSubmit} className="mt-4 flex gap-2">
            <input aria-label={l.joinLabel} placeholder={t.roomCodePlaceholder} value={joinCode}
              maxLength={4} onChange={(event) => setJoinCode(event.target.value)}
              className="min-w-0 flex-1 border-2 border-ink bg-white px-2 py-2 font-mono text-sm" />
            <button type="submit" disabled={busy || !joinCode.trim()} className={`${button} bg-paper`}>{l.joinAction}</button>
          </form>
          <button type="button" disabled={busy} onClick={launchSideBySideWindow}
            className="mt-4 hidden self-start font-mono text-xs font-bold underline underline-offset-4 md:block">
            {l.dualAction}
          </button>
        </section>
      </div>
    </div>
  );
}
