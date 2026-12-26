const gameLink = document.getElementById('game-link');
const status = document.getElementById('startup-status');
const destination = new URL(gameLink.href);
destination.search = window.location.search;
destination.hash = window.location.hash;
gameLink.href = destination.href;

const isRussian = destination.searchParams.get('lang') === 'ru';
if (isRussian) {
  document.documentElement.lang = 'ru';
  gameLink.textContent = 'Открыть игру';
  status.textContent = 'Запускаем игровой сервер…';
}

const health = new URL('/api/health', destination);
const deadline = performance.now() + 90000;

async function openWhenReady() {
  while (performance.now() < deadline) {
    try {
      const response = await fetch(health, {
        cache: 'no-store',
        signal: AbortSignal.timeout(6000),
      });
      if (response.ok && (await response.json()).status === 'ok') {
        window.location.replace(destination.href);
        return;
      }
    } catch {
      // The service can return an error or take longer while it starts.
    }

    await new Promise(resolve => setTimeout(resolve, 3000));
  }

  status.textContent = isRussian
    ? 'Не удалось проверить сервер. Откройте игру напрямую.'
    : 'Could not check the server. Open the game directly.';
}

void openWhenReady();
