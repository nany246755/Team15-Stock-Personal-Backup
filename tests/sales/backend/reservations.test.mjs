import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSalesApp } from '../../../backend/lambdas/sales/handler/app.js';
import {
  addProduct, addShop, addStock, addUser, inconsistencies, makeOverdue, openTestDatabase, reserved, startServer, status,
} from './support/testDatabase.mjs';

const pool = await openTestDatabase();
const skip = pool ? false : 'Start the test database: npm --prefix backend run testdb:start';
const dbTest = (name, run) => test(name, { skip }, run);

let server; let shop; let cashier;
before(async () => {
  if (!pool) return;
  const verifyToken = (token) => {
    if (token === 'bad') throw new Error('bad token');
    return { sub: token };
  };
  server = await startServer(createSalesApp({ pool, verifyToken }));
  shop = await addShop(pool);
  cashier = await addUser(pool, 'CASHIER', shop);
});
after(async () => {
  await server?.close();
  await pool?.end();
});

const path = '/api/sales/reservations';
const basket = (items, requestId = randomUUID()) => ({
  requestId, items: items.map(([productId, quantity]) => ({ productId, quantity })),
});
const hold = (items, { user = cashier, requestId } = {}) => server.call(user, 'POST', path, basket(items, requestId));
const release = (id, user = cashier) => server.call(user, 'DELETE', `${path}/${id}`);
const isError = (response, httpStatus, code) => {
  assert.equal(response.status, httpStatus, JSON.stringify(response.body));
  assert.equal(response.body.error.code, code);
  assert.ok(response.body.error.requestId);
};

dbTest('a hold reserves stock in both tables for at most 10 minutes', async () => {
  const product = await addProduct(pool, shop, 5);
  const sent = Date.now();
  const { status: code, body } = await hold([[product, 2], [product, 1]]);
  assert.equal(code, 201);
  assert.deepEqual(body.items, [{ productId: product, quantity: 3 }]);
  assert.equal(body.shopId, shop);
  const minutes = (Date.parse(body.expiresAt) - sent) / 60_000;
  assert.ok(minutes > 9.9 && minutes <= 10.1, `${minutes}`);
  assert.equal(await reserved(pool, shop, product), 3);
  assert.deepEqual(await inconsistencies(pool), []);
});

dbTest('one short item rejects the whole basket', async () => {
  const enough = await addProduct(pool, shop, 5);
  const short = await addProduct(pool, shop, 1);
  const requestId = randomUUID();
  const response = await hold([[enough, 2], [short, 2]], { requestId });
  isError(response, 409, 'INSUFFICIENT_STOCK');
  assert.deepEqual(response.body.error.details.items.map(({ productId, available, requested }) => [productId, available, requested]), [[short, 1, 2]]);
  assert.equal(await reserved(pool, shop, enough), 0);
  assert.equal((await hold([[enough, 2], [short, 1]], { requestId })).status, 201, 'the same ID works once the basket is possible');
});

dbTest('stock in another shop or the warehouse cannot be reserved', async () => {
  const other = await addShop(pool);
  const product = await addProduct(pool, other, 9);
  isError(await hold([[product, 1]]), 409, 'INSUFFICIENT_STOCK');
  await addStock(pool, shop, product, 2);
  assert.equal((await hold([[product, 2]])).status, 201);
  assert.equal(await reserved(pool, other, product), 0);
  assert.equal(await reserved(pool, shop, product), 2);
});

dbTest('archived and unknown products are refused', async () => {
  const archived = await addProduct(pool, shop, 5, { active: false });
  isError(await hold([[archived, 1]]), 422, 'PRODUCT_NOT_AVAILABLE');
  isError(await hold([[randomUUID(), 1]]), 422, 'PRODUCT_NOT_AVAILABLE');
});

dbTest('a retry returns the first hold, a changed basket is refused', async () => {
  const product = await addProduct(pool, shop, 5);
  const requestId = randomUUID();
  const first = await hold([[product, 2]], { requestId });
  const second = await hold([[product, 1], [product, 1]], { requestId });
  assert.deepEqual([first.status, second.status], [201, 200]);
  assert.deepEqual(second.body, first.body);
  assert.equal(await reserved(pool, shop, product), 2);
  isError(await hold([[product, 3]], { requestId }), 409, 'IDEMPOTENCY_CONFLICT');
  const colleague = await addUser(pool, 'CASHIER', shop);
  isError(await hold([[product, 2]], { requestId, user: colleague }), 409, 'IDEMPOTENCY_CONFLICT');
});

dbTest('releasing gives stock back once, and only to its own cashier', async () => {
  const product = await addProduct(pool, shop, 5);
  const requestId = randomUUID();
  const { body } = await hold([[product, 4]], { requestId });
  const colleague = await addUser(pool, 'CASHIER', shop);
  isError(await release(body.id, colleague), 404, 'NOT_FOUND');
  assert.equal((await release(body.id)).status, 204);
  assert.equal((await release(body.id)).status, 204);
  assert.equal(await reserved(pool, shop, product), 0);
  assert.equal(await status(pool, body.id), 'RELEASED');
  isError(await hold([[product, 4]], { requestId }), 409, 'RESERVATION_EXPIRED');
  isError(await release(randomUUID()), 404, 'NOT_FOUND');
  isError(await release('not-an-id'), 404, 'NOT_FOUND');
});

dbTest('a sold basket cannot be released', async () => {
  const product = await addProduct(pool, shop, 5);
  const { body } = await hold([[product, 1]]);
  await pool.query("UPDATE stock_reservations SET status = 'COMMITTED' WHERE id = $1", [body.id]);
  isError(await release(body.id), 409, 'INVALID_STATE');
  assert.equal(await reserved(pool, shop, product), 1);
});

dbTest('an overdue hold stops blocking stock, including its other products', async () => {
  const wanted = await addProduct(pool, shop, 2);
  const other = await addProduct(pool, shop, 2);
  const { body: old } = await hold([[wanted, 2], [other, 1]]);
  isError(await hold([[wanted, 1]]), 409, 'INSUFFICIENT_STOCK');
  await makeOverdue(pool, old.id);
  assert.equal((await hold([[wanted, 2]])).status, 201);
  assert.equal(await status(pool, old.id), 'EXPIRED');
  assert.deepEqual([await reserved(pool, shop, wanted), await reserved(pool, shop, other)], [2, 0]);
  assert.equal((await release(old.id)).status, 204);
  assert.deepEqual([await reserved(pool, shop, wanted), await reserved(pool, shop, other)], [2, 0]);
  assert.deepEqual(await inconsistencies(pool), []);
});

dbTest('releasing an overdue hold records that it expired', async () => {
  const product = await addProduct(pool, shop, 2);
  const { body } = await hold([[product, 2]]);
  await makeOverdue(pool, body.id);
  assert.equal((await release(body.id)).status, 204);
  assert.equal(await status(pool, body.id), 'EXPIRED');
  assert.equal(await reserved(pool, shop, product), 0);
});

dbTest('two cashiers want the last item: exactly one gets it', async () => {
  const colleague = await addUser(pool, 'CASHIER', shop);
  for (let round = 0; round < 10; round += 1) {
    const product = await addProduct(pool, shop, 1);
    const results = await Promise.all([hold([[product, 1]]), hold([[product, 1]], { user: colleague })]);
    assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
    assert.equal(await reserved(pool, shop, product), 1);
  }
});

dbTest('30 requests for 5 items: exactly 5 succeed', async () => {
  const product = await addProduct(pool, shop, 5);
  const results = await Promise.all(Array.from({ length: 30 }, () => hold([[product, 1]])));
  assert.equal(results.filter((result) => result.status === 201).length, 5);
  assert.equal(results.filter((result) => result.status === 409).length, 25);
  assert.equal(await reserved(pool, shop, product), 5);
});

dbTest('the same request sent 10 times at once makes one hold', async () => {
  const product = await addProduct(pool, shop, 50);
  const requestId = randomUUID();
  const results = await Promise.all(Array.from({ length: 10 }, () => hold([[product, 2]], { requestId })));
  assert.equal(new Set(results.map((result) => result.body.id)).size, 1);
  assert.deepEqual(results.map((result) => result.status).sort(), [...Array(9).fill(200), 201]);
  assert.equal(await reserved(pool, shop, product), 2);
});

dbTest('baskets in opposite order, in two shops, never deadlock', async () => {
  const second = await addShop(pool);
  const there = await addUser(pool, 'CASHIER', second);
  const [a, b] = [await addProduct(pool, shop, 100), await addProduct(pool, shop, 100)];
  await addStock(pool, second, a, 100);
  await addStock(pool, second, b, 100);
  const results = await Promise.all(Array.from({ length: 40 }, (_, index) => hold(
    index % 2 ? [[a, 1], [b, 1]] : [[b, 1], [a, 1]], { user: index % 4 < 2 ? cashier : there },
  )));
  assert.ok(results.every((result) => result.status === 201), JSON.stringify(results.map((result) => result.status)));
  assert.deepEqual([await reserved(pool, shop, a), await reserved(pool, second, b)], [20, 20]);
  assert.deepEqual(await inconsistencies(pool), []);
});

dbTest('releasing and taking over an overdue hold at once never frees it twice', async () => {
  for (let round = 0; round < 10; round += 1) {
    const product = await addProduct(pool, shop, 3);
    const { body: old } = await hold([[product, 3]]);
    await makeOverdue(pool, old.id);
    const [taken] = await Promise.all([hold([[product, 2]]), release(old.id), release(old.id)]);
    assert.ok([201, 409].includes(taken.status));
    assert.equal(await reserved(pool, shop, product), taken.status === 201 ? 2 : 0);
  }
  assert.deepEqual(await inconsistencies(pool), []);
});

dbTest('only an active cashier with an open shop may hold stock', async () => {
  const product = await addProduct(pool, shop, 5);
  const items = [[product, 1]];
  isError(await hold(items, { user: null }), 401, 'UNAUTHENTICATED');
  isError(await hold(items, { user: 'bad' }), 401, 'UNAUTHENTICATED');
  isError(await hold(items, { user: randomUUID() }), 403, 'FORBIDDEN');
  isError(await hold(items, { user: await addUser(pool, 'OWNER') }), 403, 'FORBIDDEN');
  isError(await hold(items, { user: await addUser(pool, 'PRODUCT_MANAGER') }), 403, 'FORBIDDEN');
  isError(await hold(items, { user: await addUser(pool, 'CASHIER') }), 403, 'NO_ACTIVE_SHOP');

  const closed = await addShop(pool);
  const stranded = await addUser(pool, 'CASHIER', closed);
  await pool.query('UPDATE branches SET active = FALSE WHERE id = $1', [closed]);
  isError(await hold(items, { user: stranded }), 403, 'NO_ACTIVE_SHOP');

  const left = await addUser(pool, 'CASHIER', shop);
  await pool.query("UPDATE employee_shop_assignments SET ended_at = assigned_at + INTERVAL '1 second' WHERE user_id = $1", [left.id]);
  isError(await hold(items, { user: left }), 403, 'NO_ACTIVE_SHOP');

  const disabled = await addUser(pool, 'CASHIER', shop);
  await pool.query('UPDATE app_users SET is_active = FALSE WHERE id = $1', [disabled.id]);
  isError(await hold(items, { user: disabled }), 403, 'FORBIDDEN');
  assert.equal(await reserved(pool, shop, product), 0);
});

dbTest('a shop in the request is ignored', async () => {
  const other = await addShop(pool);
  const product = await addProduct(pool, other, 5);
  isError(await server.call(cashier, 'POST', path, { ...basket([[product, 1]]), shopId: other, branch_id: other }), 409, 'INSUFFICIENT_STOCK');
});

dbTest('bad requests are refused', async () => {
  const product = await addProduct(pool, shop, 5);
  const send = (body) => server.call(cashier, 'POST', path, body);
  for (const body of [
    '{broken', 'null', '[]', {}, { requestId: 'x', items: [] }, basket([]), basket([['x', 1]]),
    ...[0, -1, 1.5, '2', null, 1e9].map((quantity) => basket([[product, quantity]])),
    basket(Array.from({ length: 101 }, () => [product, 1])),
    { ...basket([[product, 1]]), requestId: "'; DROP TABLE sales; --" },
    { requestId: randomUUID(), items: [null] },
  ]) isError(await send(body), 400, 'VALIDATION_ERROR');
  isError(await server.call(cashier, 'GET', '/api/sales/nothing'), 404, 'NOT_FOUND');
  assert.equal(await reserved(pool, shop, product), 0);
});

dbTest('a stock mismatch fails safely and hides internal details', async (t) => {
  const log = t.mock.method(console, 'error', () => {});
  const product = await addProduct(pool, shop, 5);
  await pool.query('DELETE FROM stock_balances WHERE product_id = $1', [product]);
  const response = await hold([[product, 1]]);
  isError(response, 500, 'INTERNAL_ERROR');
  assert.doesNotMatch(JSON.stringify(response.body), /stock_balances|missing|at /i);
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.equal(log.mock.callCount(), 1);
  assert.equal(await reserved(pool, shop, product), 0);
  await pool.query('DELETE FROM branch_stock_balances WHERE product_id = $1', [product]);
});
