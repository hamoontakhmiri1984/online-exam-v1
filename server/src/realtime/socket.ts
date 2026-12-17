import { logEvent } from '../lib/logger';
import { periodicTask } from '../lib/periodicTask';
import type { Server as HttpServer } from 'http';
import { Server, type Socket } from 'socket.io';
import { verifyAccessToken } from '../lib/jwt';
import { env } from '../config/env';
import { isSessionValid } from '../lib/session';
import { getUserAuthSnapshot } from '../lib/userAuthCache';
import { prisma } from '../lib/prisma';
import { instructorApprovalBlockMessage } from '../lib/accountAccess';
import { isCodespacesClientOrigin } from '../lib/codespacesOrigin';

let io: Server | null = null;
let stopSweep: (() => Promise<void>) | undefined;

export async function stopSocketSweep() {
  await stopSweep?.();
}

async function isAccountAllowed(
  userId: string,
  role: string,
): Promise<boolean> {
  const user = await getUserAuthSnapshot(userId, () =>
    prisma.user.findUnique({
      where: { id: userId },
      select: { role: true, approvalStatus: true },
    }),
  );
  return Boolean(
    user && user.role === role && !instructorApprovalBlockMessage(user),
  );
}

const userRoom = (userId: string) => `user:${userId}`;
const roleRoom = (role: string) => `role:${role}`;

export function initSocket(httpServer: HttpServer): Server {
  const configuredClientOrigin = new URL(env.CLIENT_URL).origin;
  io = new Server(httpServer, {
    cors: {
      origin: (origin, callback) => {
        if (
          !origin ||
          origin === configuredClientOrigin ||
          (env.NODE_ENV === 'development' && isCodespacesClientOrigin(origin))
        ) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      credentials: true,
    },
    allowRequest: (req, callback) => {
      const origin = req.headers.origin;
      const allowed =
        !origin ||
        origin === configuredClientOrigin ||
        (env.NODE_ENV === 'development' && isCodespacesClientOrigin(origin));
      callback(null, allowed);
    },
  });

  io.use(async (socket: Socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) return next(new Error('unauthorized'));

      const payload = verifyAccessToken(token);

      // Unavailable session storage is retryable, not an authentication rejection.
      let valid: boolean;
      try {
        valid = await isSessionValid(payload.sub, payload.sid);
        if (valid && !(await isAccountAllowed(payload.sub, payload.role))) {
          return next(new Error('session-expired'));
        }
      } catch {
        return next(new Error('unavailable'));
      }
      if (!valid) return next(new Error('session-expired'));

      socket.data.userId = payload.sub;
      socket.data.sessionId = payload.sid;
      socket.data.role = payload.role;
      next();
    } catch {
      next(new Error('unauthorized'));
    }
  });

  io.on('connection', (socket: Socket) => {
    socket.join(userRoom(socket.data.userId));
    socket.join(roleRoom(socket.data.role));
  });

  stopSweep = startSocketSessionSweep(io);

  return io;
}

// Revalidate connected sessions so revocation also stops socket delivery.
const SESSION_SWEEP_INTERVAL_MS = 60_000;

function startSocketSessionSweep(server: Server) {
  return periodicTask(
    async () => {
      try {
        for (const socket of server.sockets.sockets.values()) {
          const userId = socket.data.userId as string;
          const sessionId = socket.data.sessionId as string;
          const role = socket.data.role as string;
          const validSession = await isSessionValid(userId, sessionId);
          const allowedAccount = validSession
            ? await isAccountAllowed(userId, role)
            : false;
          if (validSession && allowedAccount) continue;
          socket.emit('force-logout', { reason: 'session-ended' });
          socket.disconnect(true);
        }
      } catch (err) {
        logEvent('error', 'socket session sweep failed:', err);
      }
    },
    SESSION_SWEEP_INTERVAL_MS,
    (err) => logEvent('error', 'socket session sweep failed:', err),
  );
}

export function getIo(): Server {
  if (!io) throw new Error('Socket.io has not been initialized yet');
  return io;
}

export function forceLogoutOtherSessions(
  userId: string,
  exceptSessionIds?: string | readonly string[],
  reason = 'new-session-started',
) {
  if (!io) return;
  const preservedSessionIds = new Set(
    typeof exceptSessionIds === 'string'
      ? [exceptSessionIds]
      : (exceptSessionIds ?? []),
  );
  const room = io.sockets.adapter.rooms.get(userRoom(userId));
  if (!room) return;

  for (const socketId of room) {
    const socket = io.sockets.sockets.get(socketId);
    if (!socket) continue;
    if (preservedSessionIds.has(socket.data.sessionId as string)) continue;
    socket.emit('force-logout', { reason });
    socket.disconnect(true);
  }
}

export async function forceLogoutSession(
  userId: string,
  sessionId: string,
  reason = 'logged-out',
) {
  if (!io) return;
  const room = io.sockets.adapter.rooms.get(userRoom(userId));
  if (!room) return;

  for (const socketId of room) {
    const socket = io.sockets.sockets.get(socketId);
    if (!socket) continue;
    const socketSessionId = socket.data.sessionId as string | undefined;
    if (socketSessionId === sessionId) {
      socket.emit('force-logout', { reason });
      socket.disconnect(true);
      continue;
    }
    if (!socketSessionId) continue;
    try {
      if (!(await isSessionValid(userId, socketSessionId))) {
        socket.emit('force-logout', { reason });
        socket.disconnect(true);
      }
    } catch (error) {
      logEvent('error', 'targeted socket logout check failed:', error);
    }
  }
}
