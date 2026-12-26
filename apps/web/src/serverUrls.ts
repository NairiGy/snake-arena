const sameOrigin = import.meta.env.VITE_SAME_ORIGIN === 'true';

export const API_BASE = import.meta.env.VITE_API_URL || (sameOrigin ? '' : 'http://127.0.0.1:8080');

export const WS_BASE = import.meta.env.VITE_WS_URL || (sameOrigin
  ? `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`
  : 'ws://127.0.0.1:8080/ws');
