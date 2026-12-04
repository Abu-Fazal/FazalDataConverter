/**
 * Unified API response helpers (TRD §11.2).
 * Success: { success: true, message?, data, requestId? }
 * Error:   { success: false, error: CODE, message, details?, requestId }
 * The flat `error` code and `message` fields are kept because the frontend
 * API client reads them directly.
 */

export function sendSuccess(res, data, { status = 200, message, requestId } = {}) {
  const body = { success: true };
  if (message) body.message = message;
  body.data = data;
  if (requestId) body.requestId = requestId;
  return res.status(status).json(body);
}

export function sendError(res, { status = 500, code = 'INTERNAL_SERVER_ERROR', message, details, requestId } = {}) {
  const body = {
    success: false,
    error: code,
    message: message || 'An unexpected error occurred',
  };
  if (details !== undefined) body.details = details;
  if (requestId) body.requestId = requestId;
  return res.status(status).json(body);
}
