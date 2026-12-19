import { io, type Socket } from 'socket.io-client';
import { resolveServiceBaseUrl } from './apiClient';

type SocketLocation = {
  hostname: string;
  protocol: string;
  origin: string;
};

export type SocketConnectionConfig = {
  url: string;
  path: string;
};

// An empty production socket URL means "use the current site origin".
// Codespaces still resolves forwarded/local URLs to its isolated Vite proxy.
export function resolveSocketConnectionConfig(
  configuredSocketUrl: string | undefined,
  configuredApiUrl: string | undefined,
  currentLocation?: SocketLocation,
): SocketConnectionConfig {
  const location =
    currentLocation ??
    (typeof window !== 'undefined' ? window.location : undefined);

  if (configuredSocketUrl === '' && location) {
    return { url: location.origin, path: '/socket.io' };
  }

  const serviceUrl = resolveServiceBaseUrl(
    configuredSocketUrl ?? configuredApiUrl,
    location,
  );

  return {
    url: serviceUrl,
    path: serviceUrl === '' ? '/__api/socket.io' : '/socket.io',
  };
}

const { url: SOCKET_URL, path: SOCKET_PATH } =
  resolveSocketConnectionConfig(
    import.meta.env.VITE_SOCKET_URL as string | undefined,
    import.meta.env.VITE_API_BASE_URL as string | undefined,
  );

let socket: Socket | null = null;

// Retry unavailable session checks without treating them as logout.
const RETRY_BASE_MS = 2_000;
const RETRY_MAX_MS = 30_000;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryAttempt = 0;

function clearRetry(): void {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  retryAttempt = 0;
}

// Read the current token on each reconnect.
export function connectSocket(
  getToken: () => string | null,
  onForceLogout: (reason?: string) => void
): void {
  disconnectSocket();

  socket = io(SOCKET_URL || undefined, {
    path: SOCKET_PATH,
    auth: (cb) => cb({ token: getToken() }),
    withCredentials: true,
  });

  const current = socket;
  current.on('force-logout', (payload?: { reason?: unknown }) => {
    if (socket !== current) return;
    onForceLogout(typeof payload?.reason === 'string' ? payload.reason : undefined);
  });
  current.on('connect', () => clearRetry());
  current.on('connect_error', (err) => {
    if (err.message !== 'unavailable') return;
    if (retryTimer) return;
    const delay = Math.min(RETRY_BASE_MS * 2 ** retryAttempt, RETRY_MAX_MS);
    retryAttempt += 1;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      // Ignore events from a disconnected or replaced socket.
      if (socket === current) current.connect();
    }, delay);
  });
}

export function disconnectSocket(): void {
  clearRetry();
  socket?.removeAllListeners();
  socket?.disconnect();
  socket = null;
}
