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

// The bundled replay also works while the game server is starting.
async function setupPreview() {
  const canvas = document.getElementById('preview-canvas');
  const controls = document.getElementById('preview-controls');
  const toggle = document.getElementById('preview-toggle');
  const position = document.getElementById('preview-position');
  const context = canvas.getContext('2d');
  if (!context) return;
  try {
    const response = await fetch('./sample.json');
    if (!response.ok) return;
    const sample = await response.json();
    const frames = Array.isArray(sample) ? sample : sample.frames;
    if (!Array.isArray(frames) || !frames.length) return;
    const cell = canvas.width / 40;
    let index = 0;
    let playing = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const updateLabel = () => {
      toggle.textContent = playing ? (isRussian ? 'Пауза' : 'Pause') : (isRussian ? 'Играть' : 'Play');
    };
    const draw = () => {
      const frame = frames[index];
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = '#e4e4e7';
      for (let i = 1; i < 40; i++) {
        context.fillRect(i * cell, 0, 1, canvas.height);
        context.fillRect(0, i * cell, canvas.width, 1);
      }
      const drawCell = (point, color, inset) => {
        context.fillStyle = color;
        context.fillRect(point.x * cell + inset, point.y * cell + inset, cell - inset * 2, cell - inset * 2);
      };
      for (const point of frame.food || []) drawCell(point, '#84cc16', 2);
      for (const [i, snake] of (frame.snakes || []).entries()) {
        for (const point of snake.body || []) drawCell(point, i ? '#ea580c' : '#2563eb', 0.5);
      }
      position.value = String(index);
    };
    position.max = String(frames.length - 1);
    position.setAttribute('aria-label', isRussian ? 'Позиция повтора' : 'Preview position');
    position.addEventListener('input', () => {
      index = Number(position.value);
      playing = false;
      updateLabel();
      draw();
    });
    toggle.addEventListener('click', () => {
      playing = !playing;
      updateLabel();
    });
    canvas.hidden = false;
    canvas.parentElement.classList.add('has-preview');
    controls.hidden = false;
    updateLabel();
    draw();
    setInterval(() => {
      if (!playing || document.hidden) return;
      index = (index + 1) % frames.length;
      draw();
    }, 100);
  } catch {
    // Keep the static preview available if the sample cannot be loaded.
  }
}

void setupPreview();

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
