import { useEffect, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';

const API_BASE = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8080';

interface Props {
  onStatusChange?: (online: boolean) => void;
}

export function ServerStatusBadge({ onStatusChange }: Props) {
  const { t } = useLanguage();
  const [status, setStatus] = useState<'WAKING' | 'ONLINE'>('WAKING');
  const [rtt, setRtt] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;

    const checkHealth = async () => {
      const start = Date.now();
      try {
        const res = await fetch(`${API_BASE}/health`);
        if (res.ok && active) {
          setRtt(Math.max(1, Date.now() - start));
          setStatus('ONLINE');
          onStatusChange?.(true);
          timer = setTimeout(checkHealth, 15000);
          return;
        }
      } catch {
        // Render container still spinning up
      }
      if (active) {
        setStatus('WAKING');
        onStatusChange?.(false);
        timer = setTimeout(checkHealth, 2500);
      }
    };

    checkHealth();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [onStatusChange]);

  const isOnline = status === 'ONLINE';

  return (
    <div
      className={`inline-flex items-center gap-1.5 border border-ink/25 px-2 py-1 font-mono text-[10px] font-bold uppercase text-ink ${
        isOnline ? 'bg-[#F7FEE7]' : 'bg-[#FEFCE8]'
      }`}
    >
      <span
        className={`size-2 shrink-0 border border-ink ${
          isOnline ? 'bg-boost' : 'bg-[#EA580C]'
        }`}
      />
      <span>
        {isOnline && rtt !== null ? t.serverOnline(rtt) : t.serverWaking}
      </span>
    </div>
  );
}
