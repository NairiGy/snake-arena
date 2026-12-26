import { useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import type { Lang } from '../i18n/translations';
import { getPlayerWindowUrl, openPlayerWindow } from '../invite';
import type { ControlScheme, GameMode } from '../types/game';

const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8080';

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
  serverOnline: boolean;
  onStartRoom: (roomId: string, mode: GameMode, playerName?: string, controls?: ControlScheme) => void;
}

export function Lobby({ serverOnline, onStartRoom }: LobbyProps) {
  const { lang, t, ui } = useLanguage();
  const [loadingMode, setLoadingMode] = useState<GameMode | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [roomError, setRoomError] = useState<'createRoomFailed' | 'allowPopups' | 'rightPopupHint' | 'leftPopupHint' | 'popupsClosed' | null>(null);

  const createRoom = async (
    mode: GameMode,
    onCreated?: (roomId: string) => void,
    onFailure?: () => void,
  ) => {
    setLoadingMode(mode);
    setRoomError(null);
    try {
      const res = await fetch(`${API_BASE}/api/rooms?mode=${mode}`, {
        method: 'POST',
      });
      if (!res.ok) throw new Error('Room creation failed');
      const { roomId, matched } = await res.json();
      if (typeof roomId !== 'string' || !roomId) throw new Error('Missing room code');
      if (onCreated) {
        onCreated(roomId);
      } else if (mode === 'quick_match' && matched === 'human') {
        onStartRoom(roomId, mode, 'Player_2', 'ARROWS');
      } else {
        onStartRoom(roomId, mode, 'Player_1');
      }
    } catch {
      onFailure?.();
      setRoomError('createRoomFailed');
    } finally {
      setLoadingMode(null);
    }
  };

  const launchSideBySideWindow = () => {
    // Reserve both popups during the button click, before the room request yields.
    const windows = reserveSideBySideWindows();
    if (windows.every((popup) => !popup)) {
      setRoomError('allowPopups');
      return;
    }
    void createRoom('pvp_invite', (roomId) => {
      const { firstOpened, secondOpened } = launchDualPositionedWindows(roomId, lang, windows);
      if (firstOpened && secondOpened) return;
      if (firstOpened) {
        setRoomError('rightPopupHint');
      } else if (secondOpened) {
        setRoomError('leftPopupHint');
      } else {
        setRoomError('popupsClosed');
      }
    }, () => windows.forEach((popup) => popup?.close()));
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toLowerCase();
    if (cleaned) {
      onStartRoom(cleaned, 'pvp_invite', 'Player_2');
    }
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      {roomError && <p role="alert" className="mb-4 border-2 border-ink bg-[#FEFCE8] p-3 text-sm">{ui[roomError]}</p>}

      <div className="grid gap-6 md:grid-cols-2">
        <div className="border-2 border-ink bg-[#FEFCE8] p-6 shadow-[5px_5px_0px_#18181B]">
          <h2 className="text-2xl font-black">{t.inviteTitle}</h2>
          <p className="mt-3 text-sm text-[#3F3F46]">
            {t.inviteSoloHint}
          </p>
          <button
            type="button"
            disabled={!serverOnline || loadingMode !== null}
            onClick={launchSideBySideWindow}
            className="mt-2 w-full border-2 border-ink bg-boost px-3 py-2.5 font-mono text-xs font-bold shadow-hard disabled:opacity-50"
          >
            {t.launchDualBtn}
          </button>
          <div className="mt-5 border-t-2 border-ink/15 pt-3">
            <p className="text-sm text-[#3F3F46]">
              {t.inviteFriendHint}
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!serverOnline || loadingMode !== null}
                onClick={() => createRoom('pvp_invite')}
                className="shrink-0 border-2 border-ink bg-white px-3 py-2 font-mono text-xs font-bold shadow-hard disabled:opacity-50"
              >
                {t.newRoomBtn}
              </button>
              <form onSubmit={handleJoinSubmit} className="flex min-w-32 flex-1 gap-2">
                <input
                  type="text"
                  aria-label={ui.roomCode}
                  placeholder={t.roomCodePlaceholder}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  className="min-w-0 flex-1 border-2 border-ink bg-white px-2 py-2 font-mono text-xs"
                />
                <button
                  type="submit"
                  disabled={!serverOnline || loadingMode !== null || !joinCode.trim()}
                  className="border-2 border-ink bg-white px-2.5 py-2 font-mono text-xs font-bold disabled:opacity-50"
                >
                  {t.joinBtn}
                </button>
              </form>
            </div>
          </div>
        </div>

        <div className="flex flex-col justify-between border-2 border-[#18181B] bg-white p-6 shadow-[5px_5px_0px_#18181B]">
          <div>
            <h2 className="text-2xl font-black">{t.quickTitle}</h2>
            <p className="mt-2 text-sm text-[#3F3F46]">
              {t.quickDesc}
            </p>
            <div className="mt-4 inline-flex flex-wrap items-center gap-x-2 gap-y-1 border-2 border-ink bg-[#FEFCE8] px-3 py-2 font-mono text-xs font-bold shadow-[2px_2px_0px_#18181B]">
              {t.quickTimeline}
            </div>
          </div>
          <button
            disabled={!serverOnline || loadingMode !== null}
            onClick={() => createRoom('quick_match')}
            className="mt-6 w-full border-2 border-[#18181B] bg-[#18181B] px-4 py-3 font-mono text-sm font-bold text-white shadow-[4px_4px_0px_#84CC16] transition-transform hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0 active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loadingMode === 'quick_match' ? t.searchingBtn : t.findMatchBtn}
          </button>
        </div>

        <div className="flex flex-col justify-between border-2 border-[#18181B] bg-white p-6 shadow-[5px_5px_0px_#18181B]">
          <div>
            <h2 className="text-2xl font-black">{t.botTitle}</h2>
            <p className="mt-2 text-sm text-[#3F3F46]">
              {t.botDesc}
            </p>
          </div>
          <button
            disabled={!serverOnline || loadingMode !== null}
            onClick={() => createRoom('bot')}
            className="mt-6 w-full border-2 border-[#18181B] bg-[#EA580C] px-4 py-3 font-mono text-sm font-bold text-white shadow-[4px_4px_0px_#18181B] transition-transform hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0 active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loadingMode === 'bot' ? t.spawningBotBtn : t.fightBotBtn}
          </button>
        </div>

        <div className="flex flex-col justify-between border-2 border-[#18181B] bg-[#FFFFFF] p-6 shadow-[5px_5px_0px_#18181B]">
          <div>
            <h2 className="text-2xl font-black">{t.splitTitle}</h2>
            <p className="mt-2 text-sm text-[#3F3F46]">
              {t.splitDescPrefix}<kbd>WASD</kbd>{t.splitDescMid}<kbd>{ui.arrows}</kbd>{t.splitDescSuffix}
            </p>
          </div>
          <button
            disabled={!serverOnline || loadingMode !== null}
            onClick={() => createRoom('split_demo')}
            className="mt-6 w-full border-2 border-[#18181B] bg-[#2563EB] px-4 py-3 font-mono text-sm font-bold text-white shadow-[4px_4px_0px_#18181B] transition-transform hover:-translate-x-0.5 hover:-translate-y-0.5 active:translate-x-0 active:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loadingMode === 'split_demo' ? ui.bootingRoom : t.launchSplitBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
