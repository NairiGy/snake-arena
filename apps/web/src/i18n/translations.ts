export type Lang = 'en' | 'ru';

export const translations = {
  en: {
    // Header & Status
    replays: 'REPLAYS',
    about: 'ABOUT',
    architecture: 'ARCHITECTURE',
    serverOnline: (ms: number) => `SERVER: ONLINE (${ms}MS)`,
    serverChecking: 'SERVER: CHECKING',
    serverUnavailable: 'SERVER: STATUS UNAVAILABLE',
    mobileNotice: 'BEST EXPERIENCED ON DESKTOP WITH KEYBOARD (WASD / ARROWS)',

    // Lobby Cards
    inviteBadge: 'MULTIPLAYER ROOMS',
    inviteTitle: 'PRIVATE INVITE ROOM',
    inviteSoloHint: 'Testing alone? Tile two live clients side-by-side:',
    launchDualBtn: 'LAUNCH 2 WINDOWS (LEFT + RIGHT) ->',
    inviteFriendHint: 'Playing with a friend? Start a room or paste a code:',
    newRoomBtn: '+ NEW ROOM',
    roomCodePlaceholder: 'Code (e.g. a4f1)',
    joinBtn: 'JOIN',

    quickBadge: 'MATCHMAKING QUEUE',
    quickTitle: 'QUICK MATCH',
    quickDesc:
      'Jump into live matchmaking—if no player joins within 20 seconds, the Python AI steps in automatically.',
    quickTimeline: '0–20s: Live Player Queue  →  20s+: Auto-Bot Match',
    findMatchBtn: 'FIND MATCH ->',
    searchingBtn: 'SEARCHING...',

    botBadge: 'PYTHON FASTAPI + NUMPY',
    botTitle: 'VS PYTHON AI BOT',
    botDesc: 'Play a 1v1 match against an autonomous Python AI opponent.',
    fightBotBtn: 'FIGHT PYTHON BOT ->',
    spawningBotBtn: 'SPAWNING BOT...',

    splitBadge: '1-SCREEN TEST TOOL',
    splitTitle: 'SPLIT-SCREEN SANDBOX',
    splitDescPrefix: 'Test ',
    splitDescMid: ' vs ',
    splitDescSuffix: ' on a single screen with live latency simulation.',
    launchSplitBtn: 'LAUNCH 1-SCREEN SANDBOX ->',

    // Arena & Ready Modal
    backToLobby: '<- LOBBY',
    roomLabel: 'ROOM ID:',
    copyInvite: 'COPY INVITE URL',
    copiedInvite: 'COPIED URL!',
    controlsLabel: 'CONTROLS:',
    waitingOpponent: 'WAITING FOR OPPONENT...',
    botFallbackIn: (sec: number) => `PYTHON BOT JOINS IN ${sec}S...`,
    spawningBotNow: 'SPAWNING PYTHON BOT...',
    playVsBotNow: 'PLAY VS BOT NOW ->',
    openSecondWindow: '+ OPEN 2ND WINDOW',

    rulesTitle: 'RULES & READY',
    rule1: 'Wrap around the board when you cross an edge.',
    rule2: 'Body collisions stun for 1.5 seconds and cost up to 30 points.',
    rule3: 'Highest score wins after 60 seconds.',
    controlsHeader: 'CONTROLS',
    moveLabel: 'Move',
    boostLabel: '2x Boost',
    switchKeysBtn: 'SWITCH KEYS',
    readyBtn: 'READY',
    readyBothBtn: 'READY BOTH PLAYERS',
    waitingOtherReady: 'WAITING FOR OTHER PLAYER...',
    lobbyBtn: 'LOBBY',

    simulatedLag: (ms: number) => `SIMULATED LAG: ${ms}ms`,
    packetStreamTitle: 'LIVE WS PACKET STREAM',
    awaitingFrames: 'Awaiting WebSocket frames...',

    // Game Over
    matchComplete: 'MATCH COMPLETE',
    winnerPrefix: 'WINNER:',
    drawText: 'HEAD-ON DRAW!',
    gameOverSub:
      'Full match frames persisted. Python NumPy spatial heatmap ready in Replay Inspector.',
    watchReplayBtn: 'WATCH REPLAY + PYTHON HEATMAP ->',
    returnLobbyBtn: 'RETURN TO LOBBY',

    // Replays
    replaysHeader: 'MATCH REPLAYS & PYTHON ANALYTICS',
    recordedMatches: (n: number) => `RECORDED MATCHES (${n})`,
    noMatches: 'No matches recorded yet.',
    leaderboardTitle: 'LEADERBOARD',
    playToRank: 'Play a match to rank up!',
    heatmapOn: 'HEATMAP: ON',
    heatmapOff: 'HEATMAP: OFF',

    // About Modal
    aboutBadge: 'PROJECT OVERVIEW',
    aboutTitle: 'ABOUT THIS DEMO',
    aboutPitch:
      'An authoritative multiplayer grid battle built to showcase polyglot microservice orchestration: a deterministic 10Hz Go WebSocket server, an autonomous Python FastAPI/NumPy AI service, and a 60 FPS React Canvas frontend.',
    howToTestTitle: '3 WAYS TO TEST',
    testWay1: 'Dual Tiled Windows: Auto-opens two synced windows side-by-side.',
    testWay2: 'Quick Match / AI Bot: 20s human queue with automatic Python BFS bot fallback.',
    testWay3: '1-Screen Sandbox: Inject 0–300ms artificial lag per socket to verify server authority.',
    closeBtn: 'CLOSE',

    // Architecture Modal
    archBadge: 'POLYGLOT MICROSERVICE TOPOLOGY',
    archTitle: 'SYSTEM ARCHITECTURE',
    whyGoTitle: 'WHY GO FOR THE GAME SERVER?',
    whyGoText:
      'Isolates each room in its own goroutine with a deterministic 100ms ticker and a 2-slot FIFO input buffer—eliminating race conditions and keeping WebSocket broadcast jitter under 2ms.',
    whyPyTitle: 'WHY PYTHON FOR AI & STATS?',
    whyPyText:
      'Connects over the exact same WebSocket contract as a human client, using BFS Flood Fill to avoid self-trapping dead ends and NumPy to compute 40×40 spatial movement heatmaps post-match.',
    whyDualTitle: 'WHY DUAL-SOCKET & LAG SLIDER?',
    whyDualText:
      'Running two independent sockets with injectable latency (0–300ms) visually proves that hit detection, stun penalties, and scoring are resolved strictly on the server.',
  },

  ru: {
    // Header & Status
    replays: 'РЕПЛЕИ',
    about: 'О ПРОЕКТЕ',
    architecture: 'АРХИТЕКТУРА',
    serverOnline: (ms: number) => `СЕРВЕР: ОНЛАЙН (${ms}МС)`,
    serverChecking: 'СЕРВЕР: ПРОВЕРКА',
    serverUnavailable: 'СЕРВЕР: СТАТУС НЕДОСТУПЕН',
    mobileNotice: 'ДЛЯ ИГРЫ НУЖЕН ПК С КЛАВИАТУРОЙ (WASD / СТРЕЛКИ)',

    // Lobby Cards
    inviteBadge: 'МУЛЬТИПЛЕЕР КОМНАТЫ',
    inviteTitle: 'ПРИВАТНАЯ КОМНАТА',
    inviteSoloHint: 'Тестируете один? Откройте два окна рядом в 1 клик:',
    launchDualBtn: 'ОТКРЫТЬ 2 ОКНА (СЛЕВА + СПРАВА) ->',
    inviteFriendHint: 'Играете с другом? Создайте комнату или введите код:',
    newRoomBtn: '+ НОВАЯ КОМНАТА',
    roomCodePlaceholder: 'Код (напр. a4f1)',
    joinBtn: 'ВОЙТИ',

    quickBadge: 'ОЧЕРЕДЬ ПОИСКА',
    quickTitle: 'БЫСТРЫЙ МАТЧ',
    quickDesc:
      'Поиск живого соперника — если никто не зайдет за 20 секунд, автоматически подключится Python AI-бот.',
    quickTimeline: '0–20с: Поиск игрока  →  20с+: Авто-бой с ботом',
    findMatchBtn: 'НАЙТИ МАТЧ ->',
    searchingBtn: 'ПОИСК...',

    botBadge: 'PYTHON FASTAPI + NUMPY',
    botTitle: 'ПРОТИВ PYTHON AI-БОТА',
    botDesc: 'Сыграйте 1 на 1 против автономного ИИ-бота на Python.',
    fightBotBtn: 'ИГРАТЬ С БОТОМ ->',
    spawningBotBtn: 'ЗАПУСК БОТА...',

    splitBadge: 'ПЕСОЧНИЦА НА 1 ЭКРАНЕ',
    splitTitle: 'СПЛИТ-СКРИН ТЕСТ',
    splitDescPrefix: 'Тест ',
    splitDescMid: ' против ',
    splitDescSuffix: ' на одном экране с симуляцией задержки сети.',
    launchSplitBtn: 'ЗАПУСТИТЬ НА 1 ЭКРАНЕ ->',

    // Arena & Ready Modal
    backToLobby: '<- В ЛОББИ',
    roomLabel: 'КОМНАТА:',
    copyInvite: 'ССЫЛКА-ПРИГЛАШЕНИЕ',
    copiedInvite: 'СКОПИРОВАНО!',
    controlsLabel: 'УПРАВЛЕНИЕ:',
    waitingOpponent: 'ОЖИДАНИЕ СОПЕРНИКА...',
    botFallbackIn: (sec: number) => `PYTHON-БОТ ПОДКЛЮЧИТСЯ ЧЕРЕЗ ${sec}С...`,
    spawningBotNow: 'ПОДКЛЮЧЕНИЕ PYTHON-БОТА...',
    playVsBotNow: 'ИГРАТЬ С БОТОМ СЕЙЧАС ->',
    openSecondWindow: '+ ОТКРЫТЬ 2-Е ОКНО',

    rulesTitle: 'ПРАВИЛА И ГОТОВНОСТЬ',
    rule1: 'Сквозные стены: при выходе за край змейка появляется с другой стороны.',
    rule2: 'Столкновение с телом дает оглушение на 1.5 сек и штраф -30 очков (без смерти).',
    rule3: 'Побеждает игрок с наибольшим счетом через 60 секунд.',
    controlsHeader: 'УПРАВЛЕНИЕ',
    moveLabel: 'Движение',
    boostLabel: 'Ускорение 2x',
    switchKeysBtn: 'СМЕНИТЬ КЛАВИШИ',
    readyBtn: 'ГОТОВ',
    readyBothBtn: 'СТАРТ (ОБА ИГРОКА)',
    waitingOtherReady: 'ЖДЕМ ВТОРОГО ИГРОКА...',
    lobbyBtn: 'В ЛОББИ',

    simulatedLag: (ms: number) => `ИСКУССТВЕННЫЙ ПИНГ: ${ms}мс`,
    packetStreamTitle: 'ПОТОК WEBSOCKET-ПАКЕТОВ',
    awaitingFrames: 'Ожидание WebSocket-фреймов...',

    // Game Over
    matchComplete: 'МАТЧ ЗАВЕРШЕН',
    winnerPrefix: 'ПОБЕДИТЕЛЬ:',
    drawText: 'НИЧЬЯ!',
    gameOverSub:
      'Запись матча сохранена. Тепловая карта Python NumPy доступна в плеере реплеев.',
    watchReplayBtn: 'СМОТРЕТЬ РЕПЛЕЙ + ТЕПЛОВУЮ КАРТУ ->',
    returnLobbyBtn: 'ВЕРНУТЬСЯ В ЛОББИ',

    // Replays
    replaysHeader: 'РЕПЛЕИ МАТЧЕЙ И АНАЛИТИКА PYTHON',
    recordedMatches: (n: number) => `ЗАПИСАННЫЕ МАТЧИ (${n})`,
    noMatches: 'Пока нет записанных матчей.',
    leaderboardTitle: 'ТАБЛИЦА ЛИДЕРОВ',
    playToRank: 'Сыграйте матч, чтобы попасть в рейтинг!',
    heatmapOn: 'ТЕПЛОВАЯ КАРТА: ВКЛ',
    heatmapOff: 'ТЕПЛОВАЯ КАРТА: ВЫКЛ',

    // About Modal
    aboutBadge: 'О ДЕМО-ПРОЕКТЕ',
    aboutTitle: 'КАК ЭТО УСТРОЕНО',
    aboutPitch:
      'Мультиплеерная арена с авторитарным сервером для демонстрации полиглот-архитектуры: игровой цикл 10Hz на Go (WebSockets), автономный ИИ-бот и аналитика на Python (FastAPI + NumPy) и клиент 60 FPS на React Canvas.',
    howToTestTitle: '3 СПОСОБА ПРОТЕСТИРОВАТЬ',
    testWay1: 'Два окна рядом: автоматически открывает два синхронизированных окна слева и справа.',
    testWay2: 'Быстрый матч / AI-бот: поиск соперника 20с с авто-подключением бота на Python.',
    testWay3: 'Песочница на 1 экране: ползунок задержки (0–300мс) для проверки серверной валидации.',
    closeBtn: 'ЗАКРЫТЬ',

    // Architecture Modal
    archBadge: 'ПОЛИГЛОТ МИКРОСЕРВИСНАЯ ТОПОЛОГИЯ',
    archTitle: 'АРХИТЕКТУРА СИСТЕМЫ',
    whyGoTitle: 'ПОЧЕМУ GO ДЛЯ ИГРОВОГО СЕРВЕРА?',
    whyGoText:
      'Каждая комната работает в изолированной горутине с тикером 100мс и FIFO-буфером ввода на 2 команды — это исключает гонки данных и держит джиттер рассылки ниже 2мс.',
    whyPyTitle: 'ПОЧЕМУ PYTHON ДЛЯ ИИ И АНАЛИТИКИ?',
    whyPyText:
      'Бот подключается по тому же WebSocket-протоколу, что и человек, использует алгоритм BFS Flood Fill для обхода тупиков и NumPy для расчета тепловой карты 40×40 после матча.',
    whyDualTitle: 'ЗАЧЕМ 2 СОКЕТА И СИМУЛЯТОР ЛАГА?',
    whyDualText:
      'Два независимых WebSocket-клиента с настраиваемой задержкой (0–300мс) наглядно доказывают, что коллизии, оглушения и очки рассчитываются строго на сервере.',
  },
} as const;
