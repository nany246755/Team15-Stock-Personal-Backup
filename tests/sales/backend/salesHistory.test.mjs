import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSalesApp } from '../../../backend/lambdas/sales/handler/app.js';
import { toCursor } from '../../../backend/lambdas/sales/models/paging.js';
import { parseSalesQuery } from '../../../backend/lambdas/sales/models/salesQuery.js';
import { addProduct, addReturn, addSale, addShop, addUser, openTestDatabase, startServer } from './support/testDatabase.mjs';

const pool = await openTestDatabase();
const skip = pool ? false : 'Start the test database: npm --prefix backend run testdb:start';
const dbTest = (name, run) => test(name, { skip }, run);

let server; let shop; let otherShop; let cashier; let colleague; let owner; let milk; let tea;
const sale = {};
before(async () => {
  if (!pool) return;
  server = await startServer(createSalesApp({ pool, verifyToken: async (sub) => ({ sub }) }));
  [shop, otherShop] = [await addShop(pool), await addShop(pool)];
  cashier = await addUser(pool, 'CASHIER', shop);
  colleague = await addUser(pool, 'CASHIER', otherShop);
  owner = await addUser(pool, 'OWNER');
  [milk, tea] = [await addProduct(pool), await addProduct(pool)];
  await pool.query("UPDATE products SET name = 'Full Milk 100%', sku = 'MLK_01' WHERE id = $1", [milk]);
  await pool.query("UPDATE products SET name = 'Black tea', sku = 'TEA-02' WHERE id = $1", [tea]);
  const add = (name, values) => addSale(pool, { shopId: shop, cashierId: cashier.id, ...values }).then((made) => { sale[name] = made; });
  await add('first', { at: '2026-10-01T10:00:00Z', items: [[milk, 2, '42.50']] });
  await add('card', { at: '2026-10-02T10:00:00Z', method: 'CARD_MACHINE', reference: 'APPR-77', items: [[tea, 1, '63.10'], [milk, 1, '40.00']] });
  await add('last', { at: '2026-10-03T00:00:00Z', items: [[tea, 3, '63.10']] });
  await add('pending', { at: '2026-10-02T11:00:00Z', state: 'PENDING', status: 'PENDING', items: [[tea, 9, '63.10']] });
  await addSale(pool, { shopId: otherShop, cashierId: colleague.id, at: '2026-10-02T12:00:00Z', items: [[milk, 5, '42.50']] }).then((made) => { sale.other = made; });
});
after(async () => {
  await server?.close();
  await pool?.end();
});

const list = (query = {}, user = cashier) => server.call(user, 'GET', `/api/sales?${new URLSearchParams(query)}`);
const get = (id, user = cashier) => server.call(user, 'GET', `/api/sales/${id}`);
const ids = (response) => response.body.sales.map(({ id }) => id);
const isError = (response, httpStatus, code) => {
  assert.equal(response.status, httpStatus, JSON.stringify(response.body));
  assert.equal(response.body.error.code, code);
};

dbTest('a cashier sees completed sales of the current shop, newest first', async () => {
  const response = await list();
  assert.equal(response.status, 200);
  assert.deepEqual(ids(response), [sale.last.id, sale.card.id, sale.first.id]);
  const [, card] = response.body.sales;
  assert.deepEqual([card.shopId, card.cashierName, card.paymentMethod, card.externalPaymentReference, card.completedAt, card.total], [shop, 'Test CASHIER', 'CARD_MACHINE', 'APPR-77', '2026-10-02T10:00:00.000Z', '103.10']);
  assert.deepEqual(card.items.map(({ name, quantity, unitPrice }) => [name, quantity, unitPrice]), [['Black tea', 1, '63.10'], ['Full Milk 100%', 1, '40.00']]);
  assert.deepEqual(response.body.summary, { count: 3, units: 7, amount: '377.40', cash: '274.30', card: '103.10' });
  assert.equal(response.body.nextCursor, null);
});

dbTest('a cashier cannot see another shop, even by asking for it', async () => {
  assert.deepEqual(ids(await list({ shopId: otherShop })), [sale.last.id, sale.card.id, sale.first.id]);
  isError(await get(sale.other.id), 404, 'NOT_FOUND');
  assert.deepEqual(ids(await list({}, colleague)), [sale.other.id]);
  assert.equal((await get(sale.other.id, colleague)).body.total, '212.50');
});

dbTest('the Owner sees every shop, or one', async () => {
  assert.equal((await list({}, owner)).body.summary.count, 4);
  assert.deepEqual(ids(await list({ shopId: otherShop }, owner)), [sale.other.id]);
  assert.equal((await get(sale.other.id, owner)).status, 200);
});

dbTest('other people are refused', async () => {
  isError(await list({}, null), 401, 'UNAUTHENTICATED');
  isError(await list({}, await addUser(pool, 'PRODUCT_MANAGER')), 403, 'FORBIDDEN');
  isError(await get(sale.first.id, await addUser(pool, 'PRODUCT_MANAGER')), 403, 'FORBIDDEN');
  isError(await list({}, await addUser(pool, 'CASHIER')), 403, 'NO_ACTIVE_SHOP');
});

dbTest('a reassigned cashier sees the new shop only', async () => {
  const mover = await addUser(pool, 'CASHIER', shop);
  assert.equal((await list({}, mover)).body.summary.count, 3);
  await pool.query("UPDATE employee_shop_assignments SET ended_at = assigned_at + INTERVAL '1 second' WHERE user_id = $1", [mover.id]);
  await pool.query('INSERT INTO employee_shop_assignments (user_id, shop_id) VALUES ($1, $2)', [mover.id, otherShop]);
  assert.deepEqual(ids(await list({}, mover)), [sale.other.id]);
  isError(await get(sale.first.id, mover), 404, 'NOT_FOUND');
});

dbTest('the from moment is included and the to moment is not', async () => {
  assert.deepEqual(ids(await list({ from: '2026-10-01T10:00:00Z', to: '2026-10-03T00:00:00Z' })), [sale.card.id, sale.first.id]);
  assert.deepEqual(ids(await list({ from: '2026-10-01T10:00:00.001Z', to: '2026-10-03T00:00:00.001Z' })), [sale.last.id, sale.card.id]);
  assert.deepEqual(ids(await list({ from: '2026-10-03T02:00:00+02:00' })), [sale.last.id]);
});

dbTest('the payment filter changes the list and amount, not the two totals', async () => {
  const card = await list({ paymentMethod: 'CARD_MACHINE' });
  assert.deepEqual(ids(card), [sale.card.id]);
  assert.deepEqual(card.body.summary, { count: 1, units: 2, amount: '103.10', cash: '274.30', card: '103.10' });
  const cash = await list({ paymentMethod: 'CASH' });
  assert.deepEqual(cash.body.summary, { count: 2, units: 5, amount: '274.30', cash: '274.30', card: '103.10' });
});

dbTest('search finds receipts, references, names and SKUs, literally', async () => {
  assert.deepEqual(ids(await list({ search: `#${sale.card.id.slice(0, 8).toUpperCase()}` })), [sale.card.id]);
  assert.deepEqual(ids(await list({ search: ' appr-7 ' })), [sale.card.id]);
  assert.deepEqual(ids(await list({ search: 'full milk' })), [sale.card.id, sale.first.id]);
  assert.deepEqual(ids(await list({ search: 'tea-02' })), [sale.last.id, sale.card.id]);
  assert.deepEqual(ids(await list({ search: '100%' })), [sale.card.id, sale.first.id]);
  for (const search of ['%', '_']) {
    assert.deepEqual(ids(await list({ search })), [sale.card.id, sale.first.id], search);
  }
  for (const search of ["' OR 1=1 --", 'zzz', '\\']) {
    const none = await list({ search });
    assert.deepEqual([none.status, ids(none)], [200, []]);
    assert.deepEqual(none.body.summary, { count: 0, units: 0, amount: '0.00', cash: '0.00', card: '0.00' });
  }
});

dbTest('pages neither repeat nor miss sales, even at the same moment or with new sales', async () => {
  const busy = await addShop(pool);
  const user = await addUser(pool, 'CASHIER', busy);
  const made = [];
  for (const at of ['2026-10-05T10:00:00.123456Z', '2026-10-05T10:00:00.123457Z', '2026-10-05T10:00:00.123457Z', '2026-10-05T10:00:00.123457Z', '2026-10-05T10:00:00.123999Z', '2026-10-06T10:00:00Z', '2026-10-07T10:00:00Z']) {
    made.push((await addSale(pool, { shopId: busy, cashierId: user.id, at, items: [[milk, 1, '1.00']] })).id);
  }
  const seen = [];
  let cursor = '';
  do {
    const response = await list({ limit: 2, ...(cursor && { cursor }) }, user);
    assert.equal(response.status, 200);
    assert.ok(response.body.sales.length <= 2);
    seen.push(...ids(response));
    cursor = response.body.nextCursor;
    if (seen.length === 2) {
      assert.deepEqual(response.body.summary, { count: 7, units: 7, amount: '7.00', cash: '7.00', card: '0.00' });
      await addSale(pool, { shopId: busy, cashierId: user.id, at: '2026-10-08T10:00:00Z', items: [[milk, 1, '1.00']] });
    }
  } while (cursor);
  assert.equal(seen.length, 7);
  assert.deepEqual([...seen].sort(), [...made].sort());
});

dbTest('returned and waiting quantities are shown, rejected ones are not', async () => {
  const { id, itemIds: [item] } = await addSale(pool, { shopId: otherShop, cashierId: colleague.id, at: '2026-09-01T10:00:00Z', items: [[milk, 9, '42.50']] });
  for (const [state, quantity] of [['PROCESSED', 2], ['PROCESSED', 1], ['PENDING', 1], ['APPROVED', 1], ['REJECTED', 4]]) {
    await addReturn(pool, { saleId: id, cashierId: colleague.id, ownerId: owner.id, state, items: [[item, quantity]] });
  }
  const { body } = await get(id, colleague);
  assert.deepEqual([body.items[0].saleItemId, body.items[0].quantity, body.items[0].returnedQuantity, body.items[0].pendingQuantity], [item, 9, 3, 2]);
  assert.equal(body.total, '382.50', 'a return never changes the original total');
});

dbTest('no answer contains a cost', async () => {
  const answers = JSON.stringify([await list(), await get(sale.first.id), await list({}, owner)].map(({ body }) => body));
  assert.doesNotMatch(answers, /cost|7\.7777|margin/i);
});

dbTest('a real checkout appears first in history, in the same form', async () => {
  const product = await addProduct(pool, shop, 5);
  const held = await server.call(cashier, 'POST', '/api/sales/reservations', { requestId: randomUUID(), items: [{ productId: product, quantity: 2 }] });
  const sold = await server.call(cashier, 'POST', '/api/sales/checkout', {
    requestId: randomUUID(), reservationId: held.body.id, paymentMethod: 'CASH', paymentConfirmed: true, prices: [{ productId: product, unitPrice: '10.00' }],
  });
  assert.equal(sold.status, 201);
  assert.deepEqual((await list({ limit: 1 })).body.sales[0], sold.body);
  assert.deepEqual((await get(sold.body.id)).body, sold.body);
});

dbTest('unfinished and unknown sales are not found', async () => {
  isError(await get(sale.pending.id), 404, 'NOT_FOUND');
  isError(await get(randomUUID()), 404, 'NOT_FOUND');
  isError(await get('not-an-id'), 404, 'NOT_FOUND');
});

dbTest('bad filters are refused over HTTP', async () => {
  const impossible = toCursor({ cursorTime: '2026-99-99 10:00:00+00', id: randomUUID() });
  for (const query of [`cursor=${impossible}`, 'from=2026-02-30T00:00:00Z', 'from=yesterday', 'limit=0', 'limit=101', 'limit=abc', 'cursor=abc', 'paymentMethod=ONLINE', 'from=2026-10-02T00:00:00Z&to=2026-10-01T00:00:00Z', 'from=2026-10-02T00:00:00Z&from=2026-10-03T00:00:00Z', `search=${'x'.repeat(101)}`, 'shopId=5']) {
    isError(await server.call(cashier, 'GET', `/api/sales?${query}`), 400, 'VALIDATION_ERROR');
  }
});

test('bad cursors and dates are refused', () => {
  const code = { code: 'VALIDATION_ERROR' };
  const pack = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const good = toCursor({ cursorTime: '2026-10-05 10:00:00.123457+00', id: randomUUID() });
  assert.equal(parseSalesQuery({ cursor: good }).cursorTime, '2026-10-05 10:00:00.123457+00');
  for (const cursor of [pack(null), pack([]), pack(['now()', randomUUID()]), pack(['2026-10-05 10:00:00+00', "'; --"]), pack([5, 5]), pack({})]) {
    assert.throws(() => parseSalesQuery({ cursor }), code);
  }
  for (const from of ['2026-10-01', '2026-10-01T00:00:00', '2026-13-01T00:00:00Z', { $gt: '' }, ['x']]) {
    assert.throws(() => parseSalesQuery({ from }), code);
  }
});
