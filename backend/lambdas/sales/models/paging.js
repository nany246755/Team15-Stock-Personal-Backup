import { invalid, uuid } from './validation.js';

const DATABASE_TIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/;
const MAX_LIMIT = 100;

export function text(value, name) {
  if (value === undefined || value === '') return null;
  if (typeof value !== 'string') throw invalid(`Send ${name} only once.`);
  return value;
}

export function limitOf(query) {
  const limit = text(query.limit, 'limit') ?? '20';
  if (!/^\d{1,3}$/.test(limit) || Number(limit) < 1 || Number(limit) > MAX_LIMIT) throw invalid(`limit must be between 1 and ${MAX_LIMIT}.`);
  return Number(limit);
}

// The exact database time keeps its microseconds, so no sale is skipped or repeated between pages.
export const toCursor = ({ cursorTime, id }) => Buffer.from(JSON.stringify([cursorTime, id])).toString('base64url');

export function fromCursor(value) {
  if (!value) return { cursorTime: null, cursorId: null };
  let parts;
  try {
    parts = JSON.parse(Buffer.from(value, 'base64url').toString());
  } catch {
    throw invalid('cursor is not valid.');
  }
  if (!Array.isArray(parts) || parts.length !== 2 || !DATABASE_TIME.test(parts[0])) throw invalid('cursor is not valid.');
  return { cursorTime: parts[0], cursorId: uuid(parts[1], 'cursor') };
}
