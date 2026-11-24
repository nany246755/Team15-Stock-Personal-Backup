import { AppError } from '../../../shared/errors/AppError.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const invalid = (message) => new AppError(400, 'VALIDATION_ERROR', message);

export function uuid(value, name) {
  if (typeof value !== 'string' || !UUID.test(value)) throw invalid(`${name} must be a UUID.`);
  return value.toLowerCase();
}

export function idFromPath(value) {
  if (!UUID.test(value)) throw new AppError(404, 'NOT_FOUND', 'This does not exist.');
  return value.toLowerCase();
}
