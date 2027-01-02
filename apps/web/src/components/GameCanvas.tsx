import { useEffect, useRef, type ReactNode } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { StateTickMsg } from '../types/game';
import { getSnakeColors } from './snakeColor';

interface GameCanvasProps {
  current: StateTickMsg | null;
  previous: StateTickMsg | null;
  lastTickAt: number;
  heatmap?: number[][] | null;
  showHeatmap?: boolean;
  size?: number;
  waitingLabel?: string;
  waitingAction?: ReactNode;
}

const GRID_SIZE = 40;
const TICK_MS = 100;

export function GameCanvas({
  current,
  previous,
  lastTickAt,
  heatmap,
  showHeatmap = false,
  size = 420,
  waitingLabel,
  waitingAction,
}: GameCanvasProps) {
  const { t } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let rafId: number;

    const render = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const pixels = Math.max(1, Math.round(canvas.clientWidth * window.devicePixelRatio));
      if (canvas.width !== pixels || canvas.height !== pixels) {
        canvas.width = pixels;
        canvas.height = pixels;
      }
      const scale = pixels / size;
      const cell = size / GRID_SIZE;

      // Draw the grid in device pixels before switching to logical board coordinates.
      ctx.resetTransform();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, pixels, pixels);
      ctx.fillStyle = '#E4E4E7';
      const gridLine = Math.max(1, Math.round(scale));
      for (let i = 1; i < GRID_SIZE; i++) {
        const pos = Math.round(i * pixels / GRID_SIZE);
        ctx.fillRect(pos, 0, gridLine, pixels);
        ctx.fillRect(0, pos, pixels, gridLine);
      }
      ctx.setTransform(scale, 0, 0, scale, 0, 0);

      // 2. Optional Python NumPy Spatial Heatmap Overlay
      if (showHeatmap && heatmap && heatmap.length === GRID_SIZE) {
        for (let y = 0; y < GRID_SIZE; y++) {
          for (let x = 0; x < GRID_SIZE; x++) {
            const intensity = heatmap[y]?.[x] ?? 0;
            if (intensity > 0) {
              ctx.fillStyle = intensity < 0.5
                ? 'rgba(250, 204, 21, 0.35)'
                : 'rgba(234, 88, 12, 0.72)';
              ctx.fillRect(x * cell, y * cell, cell, cell);
            }
          }
        }
      }

      if (!current) {
        rafId = requestAnimationFrame(render);
        return;
      }

      // 3. Draw Food (Electric Lime squares with crisp black border)
      for (const f of current.food) {
        ctx.fillStyle = '#84CC16';
        ctx.fillRect(f.x * cell + 1, f.y * cell + 1, cell - 2, cell - 2);
        ctx.strokeStyle = '#18181B';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(f.x * cell + 1, f.y * cell + 1, cell - 2, cell - 2);
      }

      // 4. Draw Snakes with 60 FPS head interpolation between 100ms server ticks
      const alpha = Math.min(1, Math.max(0, (Date.now() - lastTickAt) / TICK_MS));

      current.snakes.forEach((snake) => {
        if (!snake.alive && snake.body.length === 0) return;
        const { fill: primaryColor } = getSnakeColors(snake.name);
        const prevSnake = previous?.snakes.find((s) => s.id === snake.id);
        const stunned = (snake.stunTicks ?? 0) > 0;
        if (stunned) {
          ctx.save();
          ctx.setLineDash([2, 2]);
          ctx.globalAlpha = Math.floor(Date.now() / 180) % 2 === 0 ? 0.45 : 0.8;
        }

        snake.body.forEach((seg, segIdx) => {
          let drawX = seg.x;
          let drawY = seg.y;

          // Interpolate smoothly if previous position exists and distance is <= 2 cells
          if (
            current.status === 'PLAYING' && !stunned &&
            prevSnake &&
            prevSnake.body[segIdx] &&
            Math.abs(seg.x - prevSnake.body[segIdx].x) <= 2 &&
            Math.abs(seg.y - prevSnake.body[segIdx].y) <= 2
          ) {
            drawX = prevSnake.body[segIdx].x + (seg.x - prevSnake.body[segIdx].x) * alpha;
            drawY = prevSnake.body[segIdx].y + (seg.y - prevSnake.body[segIdx].y) * alpha;
          }

          ctx.fillStyle = !snake.alive
            ? '#A1A1AA'
            : segIdx === 0
              ? '#18181B'
              : snake.boosting
                ? '#FACC15'
                : primaryColor;

          ctx.fillRect(drawX * cell + 0.5, drawY * cell + 0.5, cell - 1, cell - 1);

          if (segIdx === 0 || stunned) {
            ctx.strokeStyle = primaryColor;
            ctx.lineWidth = 2;
            ctx.strokeRect(drawX * cell + 1, drawY * cell + 1, cell - 2, cell - 2);
          }
        });
        if (stunned) ctx.restore();
      });

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [current, previous, lastTickAt, heatmap, showHeatmap, size]);

  return (
    <div className="relative max-w-full bg-white outline-2 outline-ink shadow-hard" style={{ width: size }}>
      <canvas aria-label={t.boardLabel} ref={canvasRef} width={size} height={size} className="block aspect-square h-auto w-full" />
      {current?.status === 'WAITING' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center px-4">
          <div className="w-full border-2 border-ink bg-paper/95 px-2 py-4 text-center font-mono text-sm font-bold text-ink shadow-hard sm:text-base">
            <p role="status">{waitingLabel ?? t.waitingOpponent}</p>
            {waitingAction && <div className="pointer-events-auto mt-3">{waitingAction}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
