export const arenaText = {
  en: {
    networkHelp: 'The server ticks every 100 ms. Delay applies in both directions. Adding 300 ms increases ping round-trip time (RTT) by about 600 ms.',
    presets: 'Delay presets', guided: 'Network experiment', guide: 'Set Client 2 to 300 ms, then steer both snakes. Compare their tick numbers and the packet stream.',
    applyGuide: 'Apply 300 ms to Client 2', resetDelay: 'Reset delays', pause: 'Pause stream', resume: 'Resume stream',
    raw: 'Raw packet', boostReady: 'Boost available', boostLocked: 'Grow to 4 segments to boost', stunned: 'Stunned',
    foodRule: 'Food gives 10 points. Boost needs at least 4 segments and sheds tail segments.',
    countdown: 'Match starts in', disconnect: 'Connection closed', retry: 'Retry connection', rematch: 'Play again',
    rematchError: 'Could not create a new room. Try again.', creating: 'Creating room…',
    invalid_room: 'This room does not exist.', room_full: 'This room already has two players.',
    bot_unavailable: 'The bot service is unavailable. Try again.', room_expired: 'This room has expired.',
    opponent_left: 'Your opponent left the match.', connection_lost: 'The connection to the server was lost.',
    EAT: 'ate food', BOOST: 'boosted', STUNNED: 'was stunned',
  },
  ru: {
    networkHelp: 'Сервер обновляет игру каждые 100 мс. Задержка действует в обе стороны. При 300 мс время ответа на ping (RTT) вырастет примерно на 600 мс.',
    presets: 'Задержка', guided: 'Сетевой эксперимент', guide: 'Установите 300 мс для клиента 2 и управляйте обеими змейками. Сравните номера тиков и поток пакетов.',
    applyGuide: 'Установить 300 мс для клиента 2', resetDelay: 'Сбросить задержки', pause: 'Пауза потока', resume: 'Продолжить поток',
    raw: 'Исходный пакет', boostReady: 'Ускорение доступно', boostLocked: 'Для ускорения нужны 4 сегмента', stunned: 'Оглушение',
    foodRule: 'Еда даёт 10 очков. Для ускорения нужны 4 сегмента. Ускорение сокращает хвост.',
    countdown: 'До начала матча', disconnect: 'Соединение закрыто', retry: 'Повторить подключение', rematch: 'Играть снова',
    rematchError: 'Не удалось создать комнату. Повторите попытку.', creating: 'Создаём комнату…',
    invalid_room: 'Такой комнаты нет.', room_full: 'В комнате уже два игрока.',
    bot_unavailable: 'Сервис бота недоступен. Повторите попытку.', room_expired: 'Срок действия комнаты истёк.',
    opponent_left: 'Соперник покинул матч.', connection_lost: 'Соединение с сервером потеряно.',
    EAT: 'съел еду', BOOST: 'ускорился', STUNNED: 'оглушён',
  },
} as const;

export function describePacket(summary: string, raw: unknown, names: Record<string, string>, lang: 'en' | 'ru') {
  if (!raw || typeof raw !== 'object' || !('events' in raw) || !Array.isArray(raw.events) || !raw.events.length) return summary;
  const labels = arenaText[lang];
  const events = raw.events.filter((event): event is string => typeof event === 'string').map((event) => {
    const split = event.lastIndexOf('_');
    const id = event.slice(0, split);
    const kind = event.slice(split + 1);
    if (kind === 'EAT' || kind === 'BOOST' || kind === 'STUNNED') return (names[id] || id) + ' ' + labels[kind];
    return event;
  });
  return 'TICK #' + ('tick' in raw ? raw.tick : '?') + ' · ' + events.join(', ');
}
