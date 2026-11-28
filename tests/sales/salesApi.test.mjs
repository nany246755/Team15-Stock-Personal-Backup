import test from 'node:test';
import assert from 'node:assert/strict';
import { createSalesApi } from '../../frontend/src/services/salesApi.js';
import { getCashierDashboard } from '../../frontend/src/services/cashierDashboardApi.js';

// A pretend API client: records each call and answers from a list.
function fakeApi(answers) {
  const calls = [];
  const take = (method) => async (path, query) => {
    calls.push({ method, path, query });
    return typeof answers[0] === 'function' ? answers.shift()(query) : answers.shift();
  };
  return { calls, api: { get: take('get'), getText: take('getText'), post: take('post'), delete: take('delete') } };
}

const line = (id, price, extra = {}) => ({ saleItemId: id, productId: `p-${id}`, name: `Item ${id}`, sku: `SKU-${id}`, category: 'Dairy', quantity: 2, unitPrice: price, returnedQuantity: 0, pendingQuantity: 0, ...extra });
const sale = (id) => ({ id, cashierName: 'Ahmed', paymentMethod: 'CASH', completedAt: '2026-11-28T10:00:00.000Z', total: '20.00', items: [line(`${id}-1`, '10.00')] });
const summary = { count: 3, units: 6, amount: '60.00', cash: '60.00', card: '0.00' };

test('sales keep the page\'s field names: id and sellingPrice for each line', async () => {
  const { api, calls } = fakeApi([{ sales: [sale('s1')], nextCursor: null, summary }]);
  const { sales, summary: got } = await createSalesApi(api).listSales({ from: 'a', to: 'b', paymentMethod: '', search: 'milk', limit: 20 });
  assert.deepEqual(calls[0], { method: 'get', path: '/sales', query: { from: 'a', to: 'b', paymentMethod: '', search: 'milk', cursor: undefined, limit: 20 } });
  assert.deepEqual(sales[0].items[0], { productId: 'p-s1-1', name: 'Item s1-1', sku: 'SKU-s1-1', category: 'Dairy', quantity: 2, returnedQuantity: 0, pendingQuantity: 0, id: 's1-1', sellingPrice: '10.00' });
  assert.deepEqual(got, summary);
});

test('"Show more" past 100 reads the next pages with the cursor, and stops at the limit', async () => {
  const many = (from, count) => Array.from({ length: count }, (_, index) => sale(`s${from + index}`));
  const { api, calls } = fakeApi([
    { sales: many(0, 100), nextCursor: 'c1', summary },
    { sales: many(100, 20), nextCursor: 'c2', summary: { ...summary, count: 999 } },
  ]);
  const { sales, summary: got } = await createSalesApi(api).listSales({ limit: 120 });
  assert.equal(sales.length, 120);
  assert.deepEqual(calls.map(({ query }) => [query.cursor, query.limit]), [[undefined, 100], ['c1', 20]]);
  assert.equal(got.count, 3, 'the totals come from the first page');
});

test('the last page ends the loop even below the limit', async () => {
  const { api, calls } = fakeApi([{ sales: [sale('only')], nextCursor: null, summary }]);
  assert.equal((await createSalesApi(api).listSales({ limit: 60 })).sales.length, 1);
  assert.equal(calls.length, 1);
});

test('one sale, and returns, are adapted the same way', async () => {
  const request = { id: 'r1', saleId: 's1', status: 'PENDING', value: '10.00', items: [{ ...line('i1', '5.00'), condition: 'DAMAGED' }] };
  const { api, calls } = fakeApi([sale('s9'), { returns: [request], counts: { PENDING: 1 } }, request]);
  const salesApi = createSalesApi(api);
  assert.equal((await salesApi.getSale('a/b')).items[0].sellingPrice, '10.00');
  assert.equal(calls[0].path, '/sales/a%2Fb', 'the ID cannot change the address');
  const { returns, counts } = await salesApi.listReturns({ status: 'PENDING' });
  assert.deepEqual([returns[0].items[0].id, returns[0].items[0].sellingPrice, returns[0].items[0].condition, counts.PENDING], ['i1', '5.00', 'DAMAGED', 1]);
  assert.deepEqual(calls[1].query, { status: 'PENDING', limit: 100 });
  const body = { requestId: 'q', saleId: 's1', reason: 'Broken', itemsReceived: true, items: [{ saleItemId: 'i1', quantity: 1, condition: 'DAMAGED' }] };
  assert.equal((await salesApi.createReturn(body)).items[0].id, 'i1');
  assert.deepEqual(calls[2], { method: 'post', path: '/sales/returns', query: body });
});

test('reports: product rows get an id, trends come from "months", and the CSV has one Excel mark', async () => {
  const { api, calls } = fakeApi([
    { summary: {}, shops: [{ id: 'shop-1', name: 'Main' }] },
    { products: [{ productId: 'p1', name: 'Milk', grossProfit: '5.00' }] },
    { months: [{ month: '2026-11', grossProfit: '5.00' }] },
    '﻿"Month","Shop"\r\n',
  ]);
  const reports = createSalesApi(api);
  assert.equal((await reports.getOverview({ month: '2026-11', shopId: '' })).shops[0].name, 'Main');
  assert.deepEqual(await reports.getProducts({ month: '2026-11' }), [{ id: 'p1', name: 'Milk', grossProfit: '5.00' }]);
  assert.equal((await reports.getTrends({ endMonth: '2026-11' }))[0].month, '2026-11');
  assert.equal(await reports.exportCsv({ month: '2026-11' }), '"Month","Shop"\r\n');
  assert.deepEqual(calls.map(({ path }) => path), ['/sales/reports/overview', '/sales/reports/products', '/sales/reports/trends', '/sales/reports/export']);
  assert.equal(calls[2].query.count, 6);
});

test('the dashboard asks the backend, which finds the shop from the signed-in account', async () => {
  const { api, calls } = fakeApi([{ cashier: { name: 'Ahmed' } }]);
  assert.equal((await getCashierDashboard(api)).cashier.name, 'Ahmed');
  assert.deepEqual(calls, [{ method: 'get', path: '/dashboard/cashier', query: undefined }]);
});

test('checkout: products, barcode, hold, release and sale go to the right addresses', async () => {
  const product = { id: 'p1', name: 'Milk', sellingPrice: '42.50', available: 12 };
  const { api, calls } = fakeApi([{ products: [product] }, product, { id: 'h1', expiresAt: 'later' }, null, sale('s7')]);
  const salesApi = createSalesApi(api);
  assert.deepEqual(await salesApi.listProducts('milk'), [product]);
  assert.equal((await salesApi.findByBarcode('100 / 1')).id, 'p1');
  assert.equal((await salesApi.createReservation({ requestId: 'r', items: [{ productId: 'p1', quantity: 2 }] })).id, 'h1');
  assert.equal(await salesApi.releaseReservation('h1'), null);
  const paid = await salesApi.checkout({ requestId: 'c', reservationId: 'h1', paymentMethod: 'CASH', paymentConfirmed: true, prices: [{ productId: 'p1', unitPrice: '42.50' }] });
  assert.equal(paid.items[0].sellingPrice, '10.00', 'the receipt uses the page\'s field names');
  assert.deepEqual(calls.map(({ method, path }) => `${method} ${path}`), [
    'get /sales/products', 'get /sales/products/barcode/100%20%2F%201', 'post /sales/reservations',
    'delete /sales/reservations/h1', 'post /sales/checkout',
  ]);
  assert.deepEqual(calls[0].query, { search: 'milk', limit: 100 });
  assert.deepEqual(calls[4].query.prices, [{ productId: 'p1', unitPrice: '42.50' }]);
});

test('the Owner\'s approve and reject go to the right addresses, with the note', async () => {
  const decided = (status) => ({ id: 'r/1', status, items: [{ ...line('i1', '5.00'), condition: 'RESELLABLE' }] });
  const { api, calls } = fakeApi([decided('PROCESSED'), decided('REJECTED')]);
  const salesApi = createSalesApi(api);
  assert.equal((await salesApi.approveReturn('r/1', null)).items[0].sellingPrice, '5.00');
  assert.equal((await salesApi.rejectReturn('r/1', 'Used')).status, 'REJECTED');
  assert.deepEqual(calls, [
    { method: 'post', path: '/sales/returns/r%2F1/approve', query: { decisionReason: null } },
    { method: 'post', path: '/sales/returns/r%2F1/reject', query: { decisionReason: 'Used' } },
  ]);
});

test('the decision panel says what an approval does to stock', async () => {
  const { decisionSummary } = await import('../../frontend/src/pages/sales/ReturnApprovals/returnApprovals.js');
  assert.deepEqual(decisionSummary([
    { condition: 'RESELLABLE', quantity: 2 }, { condition: 'DAMAGED', quantity: 1 }, { condition: 'EXPIRED', quantity: 3 },
  ]), { restocked: 2, keptApart: 4 });
  assert.deepEqual(decisionSummary([]), { restocked: 0, keptApart: 0 });
});
