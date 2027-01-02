import { arenaText } from './arenaText';

interface NetworkControlsProps {
  lang: 'en' | 'ru';
  value: number;
  onChange: (value: number) => void;
}

export function NetworkControls({ lang, value, onChange }: NetworkControlsProps) {
  const text = arenaText[lang];
  return (
    <div className="mt-2.5 space-y-2 border-t border-[#E4E4E7] pt-2">
      <label className="flex flex-wrap items-center justify-between gap-2 font-bold text-[#9A3412]">
        <span>{lang === 'ru' ? 'ЗАДЕРЖКА' : 'SIMULATED LAG'}: {value}ms</span>
        <input type="range" min={0} max={500} step={25} value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          className="min-w-0 flex-1 accent-[#18181B]" />
      </label>
      <div role="group" aria-label={text.presets} className="flex flex-wrap gap-1">
        {[0, 100, 300, 500].map((ms) => (
          <button key={ms} type="button" aria-pressed={value === ms} onClick={() => onChange(ms)}
            className="border border-ink px-2 py-1 aria-pressed:bg-boost">{ms}ms</button>
        ))}
      </div>
    </div>
  );
}
