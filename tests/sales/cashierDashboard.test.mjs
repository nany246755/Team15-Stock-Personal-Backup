import test from 'node:test';
import assert from 'node:assert/strict';
import { greeting, holdReference, longDate, receiptNumber, saleWhen, stockStatus, timeLeft } from '../../frontend/src/pages/dashboards/CashierDashboard/cashierDashboard.js';
import { createReservation, getCashierDashboard, listProducts, releaseReservation } from '../../frontend/src/services/salesDemoApi.js';

test('the header uses the signed-in name and the shop\'s date', () => {
  assert.equal(greeting('Ahmed'), 'Welcome back, Ahmed!');
  assert.equal(greeting('  '), 'Welcome back!');
  assert.equal(longDate('2026-11-24'), 'Tuesday, 24 November 2026');
});

test('sale times are in the shop\'s timezone, and today says Today', () => {
  const day = { date: '2026-11-24', timezone: 'Africa/Cairo' };
  assert.equal(saleWhen('2026-11-23T22:30:00Z', day), 'Today, 00:30', 'after midnight in Cairo, still the 23rd in UTC');
  assert.equal(saleWhen('2026-11-23T21:59:00Z', day), '23 Nov, 23:59');
  assert.equal(receiptNumber('1a2b3c4d-0000'), '#1A2B3C4D');
  assert.equal(holdReference('9f8e7d6c'), 'H-9F8E7D');
});

test('the countdown never goes below zero and turns urgent in the last two minutes', () => {
  const end = '2026-11-24T10:10:00Z';
  assert.deepEqual(timeLeft(end, Date.parse('2026-11-24T10:00:00Z')), { ms: 600000, label: '10:00', urgent: false });
  assert.equal(timeLeft(end, Date.parse('2026-11-24T10:08:30Z')).label, '1:30');
  assert.equal(timeLeft(end, Date.parse('2026-11-24T10:08:30Z')).urgent, true);
  assert.deepEqual(timeLeft(end, Date.parse('2026-11-24T10:11:00Z')), { ms: 0, label: '0:00', urgent: false });
});

test('stock status follows the reorder point, like the backend', () => {
  assert.equal(stockStatus({ available: 0, reorderPoint: 5 }), 'OUT_OF_STOCK');
  assert.equal(stockStatus({ available: -1, reorderPoint: 0 }), 'OUT_OF_STOCK');
  assert.equal(stockStatus({ available: 5, reorderPoint: 5 }), 'LOW_STOCK');
  assert.equal(stockStatus({ available: 6, reorderPoint: 5 }), 'IN_STOCK');
  assert.equal(stockStatus({ available: 3 }), 'IN_STOCK');
});

test('the demo dashboard has the backend\'s shape, the signed-in name, and no cost or profit', async () => {
  const data = await getCashierDashboard({ id: 'u1', name: 'Ahmed', role: 'CASHIER' });
  assert.deepEqual(Object.keys(data), ['cashier', 'shop', 'day', 'today', 'reservations', 'recentSales', 'stockAlerts']);
  assert.deepEqual(data.cashier, { id: 'u1', name: 'Ahmed', role: 'CASHIER' });
  assert.deepEqual(Object.keys(data.today), ['salesAmount', 'transactions', 'returns', 'activeReservations']);
  assert.equal(data.recentSales.length, 5);
  assert.deepEqual(Object.keys(data.recentSales[0]), ['id', 'completedAt', 'cashierName', 'itemCount', 'total', 'status']);
  assert.ok(data.stockAlerts.items.every((item) => ['OUT_OF_STOCK', 'LOW_STOCK'].includes(item.status)));
  assert.deepEqual(data.stockAlerts.items.map(({ sku }) => sku).slice(0, 2), ['PAN-002', 'PAN-001'], 'emptiest first');
  const text = JSON.stringify(data).toLowerCase();
  for (const word of ['cost', 'profit', 'margin']) assert.equal(text.includes(word), false, word);
});

test('a new hold shows up as an active reservation, and goes when released', async () => {
  const hold = await createReservation({ requestId: 'dash-1', items: [{ productId: 'p2', quantity: 2 }] });
  let data = await getCashierDashboard();
  assert.equal(data.today.activeReservations, 1);
  assert.equal(data.reservations[0].itemCount, 2);
  assert.equal(Date.parse(data.reservations[0].expiresAt) - Date.parse(data.reservations[0].createdAt), 10 * 60 * 1000);
  await releaseReservation(hold.id);
  data = await getCashierDashboard();
  assert.deepEqual(data.reservations, []);
});

test('availability search finds a product by exact barcode, not by a few digits', async () => {
  assert.deepEqual((await listProducts('1000000000016')).map(({ sku }) => sku), ['DAI-001']);
  assert.deepEqual(await listProducts('100000'), []);
  assert.deepEqual((await listProducts('pan-00')).length, 4);
});
