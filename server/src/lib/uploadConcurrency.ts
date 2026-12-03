import type { NextFunction, Request, Response } from 'express';

// Bound in-flight multipart parsing, validation, and object-storage writes per process.
export function createUploadConcurrencyLimiter(
  maxConcurrent: number,
  message: string,
) {
  if (!Number.isSafeInteger(maxConcurrent) || maxConcurrent < 1) {
    throw new RangeError('maxConcurrent must be a positive safe integer');
  }

  let active = 0;

  return (_req: Request, res: Response, next: NextFunction): void => {
    if (active >= maxConcurrent) {
      res.status(503).json({ error: message });
      return;
    }

    active += 1;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      active = Math.max(0, active - 1);
    };

    // finish covers completed uploads; close covers aborted client connections.
    res.once('finish', release);
    res.once('close', release);
    next();
  };
}
