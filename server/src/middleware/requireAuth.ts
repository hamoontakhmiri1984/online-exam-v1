import type { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, type AccessTokenPayload } from '../lib/jwt';
import { isSessionValid } from '../lib/session';
import { getUserAuthSnapshot } from '../lib/userAuthCache';
import { prisma } from '../lib/prisma';
import { instructorApprovalBlockMessage } from '../lib/accountAccess';

declare global {
  namespace Express {
    interface Request {
      user?: AccessTokenPayload;
    }
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    return res
      .status(401)
      .json({ code: 'UNAUTHORIZED', error: 'توکن ارسال نشده' });
  }

  const token = header.slice('Bearer '.length);

  // Token failures are 401; infrastructure failures are forwarded separately.
  let payload: AccessTokenPayload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    return res
      .status(401)
      .json({ code: 'UNAUTHORIZED', error: 'توکن نامعتبر یا منقضی‌شده' });
  }

  // Forward dependency failures explicitly; Express 4 does not catch this async middleware.
  let valid: boolean;
  try {
    valid = await isSessionValid(payload.sub, payload.sid);
  } catch (err) {
    return next(err);
  }
  if (!valid) {
    return res
      .status(401)
      .json({
        code: 'UNAUTHORIZED',
        error: 'نشست شما پایان یافته است. لطفاً دوباره وارد شوید.',
      });
  }

  // Recheck account validity even when session revocation has failed.
  try {
    const user = await getUserAuthSnapshot(payload.sub, () =>
      prisma.user.findUnique({
        where: { id: payload.sub },
        select: { role: true, approvalStatus: true },
      }),
    );
    if (!user || user.role !== payload.role) {
      return res
        .status(401)
        .json({
          code: 'UNAUTHORIZED',
          error: 'حساب یا نقش کاربر دیگر معتبر نیست',
        });
    }
    const message = instructorApprovalBlockMessage(user);
    if (message)
      return res.status(401).json({ code: 'UNAUTHORIZED', error: message });
  } catch (err) {
    return next(err);
  }

  req.user = payload;
  next();
}

export function requireRole(...roles: AccessTokenPayload['role'][]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res
        .status(403)
        .json({ code: 'FORBIDDEN', error: 'دسترسی غیرمجاز' });
    }
    next();
  };
}
