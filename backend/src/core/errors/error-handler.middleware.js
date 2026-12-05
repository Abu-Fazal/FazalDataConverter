import { config } from '../config/backend.config.js';
import { logger } from '../logger/logger.service.js';
import { captureException } from '../observability/sentry.js';
import { sendError } from '../utils/response.utils.js';

function normalizeError(err) {
  if (err?.name === 'ZodError') {
    return {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: 'Request validation failed',
      details: err.issues?.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    };
  }

  if (err?.type === 'entity.parse.failed') {
    return { status: 400, code: 'INVALID_JSON', message: 'Request body is not valid JSON' };
  }

  const status = err?.status || err?.statusCode || 500;
  return {
    status,
    code: err?.code || (status === 400 ? 'BAD_REQUEST' : 'INTERNAL_SERVER_ERROR'),
    message: err?.message || 'An unexpected error occurred',
    details: err?.details,
  };
}

/** Central error handler: stable envelope, request id, no stack traces in prod. */
export function handleError(err, req, res, next) {
  if (res.headersSent) return next(err);

  const { status, code, message, details } = normalizeError(err);
  const requestId = req.id;

  logger.error('Unhandled Server Error', {
    requestId,
    code,
    status,
    method: req.method,
    path: req.originalUrl,
    error: err?.message,
  });

  if (status >= 500) {
    captureException(err, {
      requestId,
      method: req.method,
      path: req.originalUrl,
    });
  }

  const safeMessage =
    config.isProduction && status >= 500 ? 'An unexpected error occurred' : message;

  return sendError(res, { status, code, message: safeMessage, details, requestId });
}
