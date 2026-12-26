import { useEffect, useState } from 'react';
import { useLanguage } from '../i18n/LanguageContext';
import { API_BASE } from '../serverUrls';

export function ServerStatusBadge() {
  const { t } = useLanguage();
  const [status, setStatus] = useState<'CHECKING' | 'ONLINE' | 'UNAVAILABLE'>('CHECKING');
  const [rtt, setRtt] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController | undefined;

    const checkHealth = async () => {
      const start = Date.now();
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 10000);
      try {
        const res = await fetch(`${API_BASE}/api/health`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        if (!res.ok) throw new Error('Health check failed');
        if (active) {
          setRtt(Math.max(1, Date.now() - start));
          setStatus('ONLINE');
        }
      } catch {
        if (active) {
          setRtt(null);
          setStatus('UNAVAILABLE');
        }
      } finally {
        clearTimeout(timeout);
        if (active) timer = setTimeout(checkHealth, 15000);
      }
    };

    void checkHealth();
    return () => {
      active = false;
      clearTimeout(timer);
      controller?.abort();
    };
  }, []);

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
        {isOnline && rtt !== null ? t.serverOnline(rtt) : status === 'CHECKING' ? t.serverChecking : t.serverUnavailable}
      </span>
    </div>
  );
}
