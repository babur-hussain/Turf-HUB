export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId?: string,
    public readonly details?: any,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class ValidationError extends ApiError {
  constructor(message: string, code = 'VALIDATION_FAILED', requestId?: string, details?: any) {
    super(400, code, message, requestId, details);
    this.name = 'ValidationError';
  }
}

export class AuthError extends ApiError {
  constructor(message: string, code = 'UNAUTHORIZED', requestId?: string) {
    super(401, code, message, requestId);
    this.name = 'AuthError';
  }
}

export class ForbiddenError extends ApiError {
  constructor(message: string, code = 'FORBIDDEN', requestId?: string) {
    super(403, code, message, requestId);
    this.name = 'ForbiddenError';
  }
}

export class NotFoundError extends ApiError {
  constructor(message: string, code = 'NOT_FOUND', requestId?: string) {
    super(404, code, message, requestId);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends ApiError {
  constructor(message: string, code = 'CONFLICT', requestId?: string) {
    super(409, code, message, requestId);
    this.name = 'ConflictError';
  }
}

export class RateLimitError extends ApiError {
  constructor(
    message: string,
    public readonly retryAfterSeconds: number = 60,
    requestId?: string,
  ) {
    super(429, 'RATE_LIMITED', message, requestId);
    this.name = 'RateLimitError';
  }
}

export class Server5xxError extends ApiError {
  constructor(status: number, message: string, code = 'INTERNAL_SERVER_ERROR', requestId?: string) {
    super(status, code, message, requestId);
    this.name = 'Server5xxError';
  }
}
