import { fromCursor, limitOf, text } from './paging.js';
import { totalOf } from './sale.js';
import { invalid, uuid } from './validation.js';

const CONDITIONS = ['RESELLABLE', 'DAMAGED', 'EXPIRED'];
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'PROCESSED'];
const MAX_REASON = 300;

export function parseReturn(body) {
  const requestId = uuid(body?.requestId, 'requestId');
  const saleId = uuid(body.saleId, 'saleId');
  const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  if (!reason || reason.length > MAX_REASON) throw invalid(`Write a reason of at most ${MAX_REASON} characters.`);
  if (body.itemsReceived !== true) throw invalid('Confirm that you have the items.');
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 100) throw invalid('Choose the items to return.');

  const items = new Map();
  for (const item of body.items) {
    const saleItemId = uuid(item?.saleItemId, 'saleItemId');
    const { quantity, condition } = item;
    // The database keeps one condition for each sale line in a return.
    if (items.has(saleItemId)) throw invalid('Choose each item once. Send another return for another condition.');
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 10_000) throw invalid('Every quantity must be a whole number above 0.');
    if (!CONDITIONS.includes(condition)) throw invalid('Every condition must be RESELLABLE, DAMAGED or EXPIRED.');
    items.set(saleItemId, { saleItemId, quantity, condition });
  }
  return { requestId, saleId, reason, items: [...items.values()].sort((a, b) => a.saleItemId.localeCompare(b.saleItemId)) };
}

export function parseReturnsQuery(query) {
  const status = text(query.status, 'status');
  if (status && !STATUSES.includes(status)) throw invalid(`status must be one of ${STATUSES.join(', ')}.`);
  const shopId = text(query.shopId, 'shopId');
  return { status, shopId: shopId && uuid(shopId, 'shopId'), limit: limitOf(query), ...fromCursor(text(query.cursor, 'cursor')) };
}

export const sameReturn = (first, firstItems, input) =>
  first.saleId === input.saleId
  && first.reason === input.reason
  && firstItems.length === input.items.length
  && input.items.every((item) => firstItems.some((other) =>
    other.saleItemId === item.saleItemId && other.quantity === item.quantity && other.condition === item.condition));

export function toReturn({ requestedById, requestId, cursorTime, ...found }, lines) {
  return { ...found, value: totalOf(lines), items: lines.map(({ returnId, ...line }) => line) };
}

// The Owner's decision. A rejection must say why; an approval may add a note.
export function parseDecision(body, { reasonRequired }) {
  const value = body?.decisionReason;
  if (value !== undefined && value !== null && typeof value !== 'string') throw invalid('decisionReason must be text.');
  const decisionReason = (value ?? '').trim();
  if (reasonRequired && !decisionReason) throw invalid('Write why the return is rejected.');
  if (decisionReason.length > MAX_REASON) throw invalid(`The reason can have at most ${MAX_REASON} characters.`);
  return { decisionReason: decisionReason || null };
}
