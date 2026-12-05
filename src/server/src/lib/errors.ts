export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Sign in required.') {
    super(401, 'UNAUTHORIZED', message);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have access to this resource.') {
    super(403, 'FORBIDDEN', message);
    this.name = 'ForbiddenError';
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'The requested resource was not found.') {
    super(404, 'NOT_FOUND', message);
    this.name = 'NotFoundError';
  }
}

export class NotProvisionedError extends AppError {
  constructor(message: string, details?: unknown) {
    super(409, 'NOT_PROVISIONED', message, details);
    this.name = 'NotProvisionedError';
  }
}

export class GraphError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly requestId?: string;
  readonly body?: unknown;

  constructor(status: number, message: string, options?: { code?: string; requestId?: string; body?: unknown }) {
    super(message);
    this.name = 'GraphError';
    this.status = status;
    this.code = options?.code;
    this.requestId = options?.requestId;
    this.body = options?.body;
  }
}
