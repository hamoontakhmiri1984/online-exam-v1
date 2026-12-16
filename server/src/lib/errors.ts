const ERROR_CODES_BY_STATUS: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  422: 'UNPROCESSABLE_ENTITY',
  429: 'TOO_MANY_REQUESTS',
  503: 'SERVICE_UNAVAILABLE',
};

export function errorCodeForStatus(statusCode: number): string {
  return (
    ERROR_CODES_BY_STATUS[statusCode] ??
    (statusCode >= 500 ? 'INTERNAL_SERVER_ERROR' : 'HTTP_ERROR')
  );
}

// Only operational error messages are safe to expose to the client.
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly isOperational = true;
  readonly details?: Record<string, unknown>;

  constructor(
    statusCode: number,
    message: string,
    details?: Record<string, unknown>,
    code = errorCodeForStatus(statusCode),
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.name = 'AppError';
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export function notFound(message = 'یافت نشد') {
  return new AppError(404, message);
}

export function forbidden(message = 'دسترسی غیرمجاز') {
  return new AppError(403, message);
}

export function badRequest(message: string) {
  return new AppError(400, message);
}

export function conflict(message: string) {
  return new AppError(409, message);
}

export function payloadTooLarge(message: string) {
  return new AppError(413, message);
}

export function uploadLimitExceeded(message: string) {
  return new AppError(400, message, undefined, 'UPLOAD_LIMIT_EXCEEDED');
}

/**
 * Return a required route parameter only after checking that Express supplied it.
 * This keeps missing path segments from reaching database or domain operations.
 */
export function requiredRouteParam(value: string | undefined): string {
  const normalized = typeof value === 'string' ? value.trim() : '';
  if (normalized.length === 0 || normalized.length > 128) {
    throw badRequest('پارامتر مسیر نامعتبر است');
  }
  return normalized;
}
