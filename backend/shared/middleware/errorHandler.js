import { AppError } from '../errors/AppError.js';

export function notFound(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', 'This address does not exist.'));
}

function known(error) {
  if (error instanceof AppError) return error;
  if (error.type === 'entity.too.large') return new AppError(413, 'PAYLOAD_TOO_LARGE', 'The request is too large.');
  if (error.type === 'entity.parse.failed') return new AppError(400, 'VALIDATION_ERROR', 'The request is not valid JSON.');
  // A date that looks right but does not exist, such as 30 February.
  if (error.code === '22007' || error.code === '22008') return new AppError(400, 'VALIDATION_ERROR', 'A date is not valid.');
  // Another transaction kept the stock locked for too long.
  if (error.code === '55P03') return new AppError(503, 'BUSY', 'The stock is busy. Try again.');
  return null;
}

// Express recognises an error handler by its four arguments.
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);
  const safe = known(error);
  if (!safe) console.error(JSON.stringify({ requestId: req.requestId, message: error.message, code: error.code, stack: error.stack }));
  const { status, code, message, details } = safe ?? { status: 500, code: 'INTERNAL_ERROR', message: 'Something went wrong. Try again.' };
  res.status(status).json({ error: { code, message, requestId: req.requestId, ...(details && { details }) } });
}
