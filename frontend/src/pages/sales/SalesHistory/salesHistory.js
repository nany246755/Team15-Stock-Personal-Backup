import { toCents } from '../shared/money.js';

const addDays = (date, days) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);

export const dayKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export function presetRange(preset, today = new Date()) {
  switch (preset) {
    case 'today': return { from: dayKey(today), to: dayKey(today) };
    case 'yesterday': return { from: dayKey(addDays(today, -1)), to: dayKey(addDays(today, -1)) };
    case 'week': return { from: dayKey(addDays(today, -6)), to: dayKey(today) };
    default: return { from: '', to: '' };
  }
}

// shortcut: uses this computer's timezone, agree one shop timezone with the team before the API is built.
export function toInstants({ from, to }) {
  const start = (key, extraDays) => {
    const [year, month, day] = key.split('-').map(Number);
    return new Date(year, month - 1, day + extraDays).toISOString();
  };
  return { from: from ? start(from, 0) : null, to: to ? start(to, 1) : null };
}

export function dayLabel(key, today = new Date()) {
  if (key === dayKey(today)) return 'Today';
  if (key === dayKey(addDays(today, -1))) return 'Yesterday';
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

export function groupByDay(sales) {
  const days = new Map();
  for (const sale of sales) {
    const key = dayKey(new Date(sale.completedAt));
    days.set(key, [...(days.get(key) ?? []), sale]);
  }
  return [...days];
}

export const receiptNumber = (sale) => `#${sale.id.slice(0, 8).toUpperCase()}`;

const sum = (sale, value) => sale.items.reduce((total, item) => total + value(item), 0);
export const saleUnits = (sale) => sum(sale, (item) => item.quantity);
export const saleTotal = (sale) => sum(sale, (item) => toCents(item.sellingPrice) * item.quantity);
export const returnedUnits = (sale) => sum(sale, (item) => item.returnedQuantity);
export const returnedTotal = (sale) => sum(sale, (item) => toCents(item.sellingPrice) * item.returnedQuantity);

export function returnLabel(sale) {
  const returned = returnedUnits(sale);
  if (returned === 0) return '';
  return returned === saleUnits(sale) ? 'Returned' : 'Partly returned';
}

export const paymentLabel = (sale) => (sale.paymentMethod === 'CASH' ? 'Cash' : 'Card machine');
export const paymentIcon = (sale) => (sale.paymentMethod === 'CASH' ? 'cash' : 'card');
export const saleTime = (sale) =>
  new Date(sale.completedAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
