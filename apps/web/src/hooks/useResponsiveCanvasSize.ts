import { useEffect, useState } from 'react';

function measureCanvas(isSplit: boolean) {
  const width = isSplit ? (window.innerWidth - 380) / 2 : window.innerWidth - 420;
  const available = Math.min(window.innerHeight - 392, width);
  return Math.max(360, Math.min(560, Math.floor(available / 40) * 40));
}

export function useResponsiveCanvasSize(isSplit: boolean) {
  const [size, setSize] = useState(() => measureCanvas(isSplit));

  useEffect(() => {
    const updateSize = () => setSize(measureCanvas(isSplit));
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, [isSplit]);

  return size;
}
