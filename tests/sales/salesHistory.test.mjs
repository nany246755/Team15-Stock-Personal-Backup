import test from 'node:test';
import assert from 'node:assert/strict';
import * as api from '../../frontend/src/services/salesDemoApi.js';
import {
  dayLabel, groupByDay, presetRange, returnedTotal, returnLabel, saleTotal, saleUnits, toInstants,
} from '../../frontend/src/pages/sales/SalesHistory/salesHistory.js';

const today = new Date(2026, 2, 1, 15, 30);
const everything = { limit: 1000 };

test('date presets cross a month boundary correctly', () => {
  assert.deepEqual(presetRange('today', today), { from: '2026-03-01', to: '2026-03-01' });
  assert.deepEqual(presetRange('yesterday', today), { from: '2026-02-28', to: '2026-02-28' });
  assert.deepEqual(presetRange('week', today), { from: '2026-02-23', to: '2026-03-01' });
  assert.deepEqual(presetRange('all', today), { from: '', to: '' });
});

test('the To day is included up to its last moment', () => {
  const { from, to } = toInstants({ from: '2026-03-01', to: '2026-03-01' });
  assert.equal(from, new Date(2026, 2, 1).toISOString());
  assert.equal(to, new Date(2026, 2, 2).toISOString());
  assert.deepEqual(toInstants({ from: '', to: '' }), { from: null, to: null });
});

test('day headings and grouping', () => {
  assert.equal(dayLabel('2026-03-01', today), 'Today');
  assert.equal(dayLabel('2026-02-28', today), 'Yesterday');
  assert.match(dayLabel('2026-02-20', today), /20 February 2026/);
  const at = (...parts) => ({ completedAt: new Date(...parts).toISOString() });
  const groups = groupByDay([at(2026, 2, 1, 0, 5), at(2026, 1, 28, 23, 55), at(2026, 1, 28, 9)]);
  assert.deepEqual(groups.map(([key, sales]) => [key, sales.length]), [['2026-03-01', 1], ['2026-02-28', 2]]);
});

test('a return never changes the original total', () => {
  const sale = { items: [{ sellingPrice: '10.10', quantity: 3, returnedQuantity: 1 }] };
  assert.equal(saleTotal(sale), 3030);
  assert.equal(returnedTotal(sale), 1010);
  assert.equal(returnLabel(sale), 'Partly returned');
  sale.items[0].returnedQuantity = 3;
  assert.equal(returnLabel(sale), 'Returned');
  assert.equal(saleTotal(sale), 3030);
});

test('the summary covers every match, not only the visible page', async () => {
  const all = await api.listSales(everything);
  const page = await api.listSales({ limit: 5 });
  assert.equal(page.sales.length, 5);
  assert.deepEqual(page.summary, all.summary);
  const cents = all.sales.reduce((sum, sale) => sum + saleTotal(sale), 0);
  assert.equal(Math.round(Number(all.summary.amount) * 100), cents);
  assert.equal(all.summary.units, all.sales.reduce((sum, sale) => sum + saleUnits(sale), 0));
});

test('filters by payment, date and search', async () => {
  const card = await api.listSales({ ...everything, paymentMethod: 'CARD_MACHINE' });
  assert.ok(card.sales.length > 0 && card.sales.every((sale) => sale.paymentMethod === 'CARD_MACHINE'));
  const [first] = card.sales;
  const all = (await api.listSales(everything)).summary;
  assert.equal(card.summary.amount, all.card);
  assert.deepEqual([card.summary.cash, card.summary.card], [all.cash, all.card]);
  assert.equal(card.summary.units, card.sales.reduce((sum, sale) => sum + saleUnits(sale), 0));
  const edge = { ...everything, from: first.completedAt };
  assert.ok((await api.listSales(edge)).sales.some((sale) => sale.id === first.id));
  assert.ok(!(await api.listSales({ ...everything, to: first.completedAt })).sales.some((sale) => sale.id === first.id));
  for (const search of [`#${first.id.slice(0, 8).toUpperCase()}`, first.externalPaymentReference]) {
    assert.equal((await api.listSales({ ...everything, search })).sales[0].id, first.id);
  }
  assert.equal((await api.listSales({ ...everything, search: 'zzz' })).summary.count, 0);
});

test('a new sale appears first in the history', async () => {
  const hold = await api.createReservation({ requestId: 'h1', items: [{ productId: 'p5', quantity: 2 }] });
  const sale = await api.checkout({ requestId: 'c1', reservationId: hold.id, paymentMethod: 'CASH' });
  const { sales } = await api.listSales(everything);
  assert.equal(sales[0].id, sale.id);
  assert.equal(saleTotal(sales[0]), 12620);
});
