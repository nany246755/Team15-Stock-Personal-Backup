import { toCents } from '../shared/money.js';

export const conditions = [
  ['RESELLABLE', 'Good', 'check'],
  ['DAMAGED', 'Damaged', 'alert'],
  ['EXPIRED', 'Expired', 'history'],
];

export const conditionLabel = (value) => conditions.find(([key]) => key === value)[1];

export const statuses = {
  PENDING: { label: 'Waiting for Owner', icon: 'history', style: 'bg-marigold text-midnight' },
  PROCESSED: { label: 'Processed', icon: 'check', style: 'bg-stock/10 text-stock' },
  REJECTED: { label: 'Rejected', icon: 'close', style: 'bg-error/10 text-error' },
};

// Waiting requests count too, so two requests can never return more than was sold.
export const returnable = (item) => item.quantity - item.returnedQuantity - item.pendingQuantity;

// draft: { [sale item id]: { quantity, condition } }
export const draftItems = (sale, draft) =>
  sale.items
    .filter((item) => draft[item.id]?.quantity > 0)
    .map((item) => ({ ...item, ...draft[item.id] }));

export const valueOf = (items) =>
  items.reduce((total, item) => total + toCents(item.sellingPrice) * item.quantity, 0);

export const unitsOf = (items) => items.reduce((total, item) => total + item.quantity, 0);

export function missingStep(items, reason, received) {
  if (items.length === 0) return 'Choose the items to return.';
  const unset = items.find((item) => !item.condition);
  if (unset) return `Choose the condition of ${unset.name}.`;
  if (!reason.trim()) return 'Write the reason for the return.';
  if (!received) return 'Confirm that you have the items.';
  return '';
}

export function outcome(item, status) {
  const good = item.condition === 'RESELLABLE';
  if (status === 'REJECTED') return 'Stock did not change';
  if (status === 'PROCESSED') return good ? 'Back in stock' : 'Kept apart for the warehouse';
  return good ? 'Goes back to stock if approved' : 'Kept apart from stock if approved';
}

export const returnNumber = (id) => `#${id.slice(0, 8).toUpperCase()}`;

export const dateTime = (value) =>
  new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
