import { invalid, uuid } from './validation.js';

const MAX_LINES = 100;
const MAX_QUANTITY = 10_000;

// Turns an untrusted request into a clean basket: one line per product, always in the same order.
export function parseReservation(body) {
  const requestId = uuid(body?.requestId, 'requestId');
  const { items } = body;
  if (!Array.isArray(items) || items.length === 0) throw invalid('Add at least one item.');
  if (items.length > MAX_LINES) throw invalid(`A basket can have at most ${MAX_LINES} lines.`);

  const basket = new Map();
  for (const item of items) {
    const id = uuid(item?.productId, 'productId');
    const { quantity } = item;
    if (!Number.isInteger(quantity) || quantity < 1) throw invalid('Every quantity must be a whole number above 0.');
    const total = (basket.get(id) ?? 0) + quantity;
    if (total > MAX_QUANTITY) throw invalid(`A quantity can be at most ${MAX_QUANTITY}.`);
    basket.set(id, total);
  }
  return {
    requestId,
    items: [...basket]
      .map(([productId, quantity]) => ({ productId, quantity }))
      .sort((a, b) => a.productId.localeCompare(b.productId)),
  };
}

export const sameItems = (a, b) =>
  a.length === b.length
  && a.every((item, index) => item.productId === b[index].productId && item.quantity === b[index].quantity);
