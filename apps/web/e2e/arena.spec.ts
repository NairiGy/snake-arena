import { expect, test } from '@playwright/test';

test('mobile visitor can explore the bundled replay', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByText('Gameplay uses a keyboard. Explore a replay on your phone.')).toBeVisible();
  await page.getByRole('button', { name: 'View sample replay' }).click();
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Movement heatmap' })).toBeVisible();
  await page.getByRole('button', { name: 'PAUSE', exact: true }).click();
  const position = page.getByRole('slider', { name: 'Replay position' });
  await position.fill('10');
  await expect(position).toHaveValue('10');
  await page.getByRole('button', { name: 'SPEED: 1X' }).click();
  await expect(page.getByRole('button', { name: 'SPEED: 2X' })).toBeVisible();
  await page.getByRole('button', { name: 'HEATMAP: ON' }).click();
  await expect(page.getByRole('button', { name: 'HEATMAP: OFF' })).toBeVisible();
});

test('invalid room provides recovery actions', async ({ page }) => {
  // Simulate a proxy that forwards messages but strips the WebSocket close reason.
  await page.addInitScript(() => Object.defineProperty(CloseEvent.prototype, 'reason', { get: () => '' }));
  await page.goto('/?room=does-not-exist');
  const dialog = page.getByRole('dialog', { name: 'Connection closed' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('alert')).toContainText('does not exist');
  await dialog.getByRole('button', { name: 'Retry connection' }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'LOBBY' }).click();
  await expect(page.getByRole('heading', { name: 'Snake Arena' })).toBeVisible();
});

test('network sandbox exposes independent clients and packet controls', async ({ page }) => {
  const inputs: Array<{ socket: number, dir?: string }> = [];
  let sockets = 0;
  page.on('websocket', socket => {
    if (!socket.url().includes('/ws?')) return;
    const id = ++sockets;
    socket.on('framesent', ({ payload }) => {
      try {
        const message = JSON.parse(String(payload)) as { type: string, dir?: string };
        if (message.type === 'INPUT') inputs.push({ socket: id, dir: message.dir });
      } catch {
        // Ignore non-JSON frames.
      }
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open network sandbox' }).click();
  await expect(page.locator('canvas')).toHaveCount(2);
  await page.getByRole('button', { name: 'READY BOTH PLAYERS' }).click();
  await expect(page.getByText('Match starts in')).toBeVisible();
  await expect(page.getByText('WS: OPEN', { exact: true })).toHaveCount(2);
  await page.getByText('Network experiment', { exact: true }).click();
  await page.getByRole('button', { name: 'Apply 300 ms to Client 2' }).click();
  await expect(page.getByText('SIMULATED LAG: 300ms')).toBeVisible();
  await expect(page.getByRole('button', { name: '300ms', exact: true }).last()).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Pause stream' }).click();
  await expect(page.getByRole('button', { name: 'Resume stream' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume stream' }).click();
  await page.getByText('Raw packet', { exact: true }).first().click();
  await expect(page.locator('details pre').first()).toBeVisible();
  await expect(page.getByText('Match starts in')).toHaveCount(0);
  await page.keyboard.press('w');
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => inputs.some(input => input.socket === 1 && input.dir === 'UP')).toBe(true);
  await expect.poll(() => inputs.some(input => input.socket === 2 && input.dir === 'DOWN')).toBe(true);
});

test('bot match opens its recorded replay', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play vs bot', exact: true }).click();
  await page.getByRole('button', { name: 'READY', exact: true }).click();
  const completed = page.getByRole('dialog', { name: /MATCH COMPLETE/ });
  await expect(completed).toBeVisible({ timeout: 95_000 });
  await completed.getByRole('button', { name: /WATCH REPLAY/ }).click();
  await expect(page.locator('canvas')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Player statistics' })).toBeVisible();
});

test('bot rematch creates a fresh room', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play vs bot', exact: true }).click();
  const roomCode = page.getByText('ROOM ID:', { exact: true }).locator('..').locator('span').last();
  await expect(roomCode).toBeVisible();
  const previous = await roomCode.innerText();
  await page.getByRole('button', { name: 'READY', exact: true }).click();
  const completed = page.getByRole('dialog', { name: /MATCH COMPLETE/ });
  await expect(completed).toBeVisible({ timeout: 95_000 });
  await completed.getByRole('button', { name: 'Play again' }).click();
  await expect(page.getByRole('button', { name: 'READY', exact: true })).toBeVisible();
  await expect(roomCode).not.toHaveText(previous);
});
