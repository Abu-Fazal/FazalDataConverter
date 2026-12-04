/** Base class for errors that carry an HTTP status and stable machine code. */
export class ApplicationError extends Error {
  constructor(message, { status = 500, code = 'INTERNAL_SERVER_ERROR', details } = {}) {
    super(message);
    this.name = 'ApplicationError';
    this.status = status;
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export function validationError(message = 'Request validation failed', details) {
  return new ApplicationError(message, { status: 400, code: 'VALIDATION_ERROR', details });
}

export function notFoundError(message = 'Resource not found') {
  return new ApplicationError(message, { status: 404, code: 'NOT_FOUND' });
}
