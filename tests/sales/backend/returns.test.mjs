import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSalesApp } from '../../../backend/lambdas/sales/handler/app.js';
import { parseReturn } from '../../../backend/lambdas/sales/models/return.js';
import { addProduct, addReturn, addSale, addShop, addUser, inconsistencies, openTestDatabase, shopStock, startServer } from './support/testDatabase.mjs';

const pool = await openTestDatabase();
const skip = pool ? false : 'Start the test database: npm --prefix backend run testdb:start';
const dbTest = (name, run) => test(name, { skip }, run);

let server; let shop; let otherShop; let cashier; let colleague; let away; let owner; let milk; let tea;
before(async () => {
  if (!pool) return;
  server = await startServer(createSalesApp({ pool, verifyToken: async (sub) => ({ sub }) }));
  [shop, otherShop] = [await addShop(pool), await addShop(pool)];
  [cashier, colleague, away] = [await addUser(pool, 'CASHIER', shop), await addUser(pool, 'CASHIER', shop), await addUser(pool, 'CASHIER', otherShop)];
  owner = await addUser(pool, 'OWNER');
  [milk, tea] = [await addProduct(pool, shop, 50), await addProduct(pool, shop, 50)];
  await pool.query("UPDATE products SET name = 'Milk' WHERE id = $1", [milk]);
  await pool.query("UPDATE products SET name = 'Tea' WHERE id = $1", [tea]);
});
after(async () => {
  await server?.close();
  await pool?.end();
});

const rows = async (sql, values) => (await pool.query(sql, values)).rows;
const count = async (table) => Number((await rows(`SELECT COUNT(*) AS n FROM ${table}`))[0].n);
const sell = (items = [[milk, 3, '42.50'], [tea, 1, '63.10']], values = {}) =>
  addSale(pool, { shopId: shop, cashierId: cashier.id, at: '2026-10-01T10:00:00Z', items, ...values });
const body = (sale, items, extra = {}) => ({
  requestId: randomUUID(), saleId: sale.id, reason: 'Wrong item', itemsReceived: true,
  items: items.map(([saleItemId, quantity, condition = 'RESELLABLE']) => ({ saleItemId, quantity, condition })), ...extra,
});
const send = (request, user = cashier) => server.call(user, 'POST', '/api/sales/returns', request);
const list = (query = {}, user = cashier) => server.call(user, 'GET', `/api/sales/returns?${new URLSearchParams(query)}`);
const get = (id, user = cashier) => server.call(user, 'GET', `/api/sales/returns/${id}`);
const isError = (response, httpStatus, code) => {
  assert.equal(response.status, httpStatus, JSON.stringify(response.body));
  assert.equal(response.body.error.code, code);
};

dbTest('a request is saved as waiting, with its records, and changes no stock', async () => {
  const sale = await sell();
  const [milkItem, teaItem] = sale.itemIds;
  const before1 = [await shopStock(pool, shop, milk), await count('stock_movements'), await count('damaged_stock')];
  const response = await send(body(sale, [[milkItem, 2, 'DAMAGED'], [teaItem, 1]], { reason: '  Box was open  ' }));
  assert.equal(response.status, 201, JSON.stringify(response.body));
  const made = response.body;
  assert.deepEqual([made.status, made.saleId, made.shopId, made.reason, made.requestedBy, made.value, made.reviewedBy, made.reviewedAt, made.processedAt], ['PENDING', sale.id, shop, 'Box was open', 'Test CASHIER', '148.10', null, null, null]);
  assert.deepEqual(made.items.map(({ saleItemId, name, quantity, condition, unitPrice }) => [saleItemId, name, quantity, condition, unitPrice]), [[milkItem, 'Milk', 2, 'DAMAGED', '42.50'], [teaItem, 'Tea', 1, 'RESELLABLE', '63.10']]);

  const [saved] = await rows('SELECT status, branch_id, requested_by, approved_by FROM sale_returns WHERE id = $1', [made.id]);
  assert.deepEqual(saved, { status: 'PENDING', branch_id: shop, requested_by: cashier.id, approved_by: null });
  const items = await rows('SELECT restock_quantity, restock_branch_id FROM return_items WHERE sale_return_id = $1', [made.id]);
  assert.ok(items.length === 2 && items.every((item) => item.restock_quantity === 0 && item.restock_branch_id === null));
  assert.deepEqual([await shopStock(pool, shop, milk), await count('stock_movements'), await count('damaged_stock')], before1);
  const [audit] = await rows('SELECT operation, actor_id, branch_id, metadata FROM audit_log WHERE entity_id = $1', [made.id]);
  assert.deepEqual([audit.operation, audit.actor_id, audit.branch_id, audit.metadata.saleId], ['RETURN_REQUESTED', cashier.id, shop, sale.id]);
  const [event] = await rows('SELECT event_type, branch_id, payload, published_at FROM outbox_events WHERE aggregate_id = $1', [made.id]);
  assert.deepEqual([event.event_type, event.branch_id, event.payload.returnId, event.published_at], ['ReturnRequested', shop, made.id, null]);
  assert.deepEqual((await get(made.id)).body, made);
  assert.deepEqual(await inconsistencies(pool), []);
});

dbTest('waiting, approved and processed returns together never exceed the sale', async () => {
  const sale = await sell([[milk, 5, '42.50']]);
  const [item] = sale.itemIds;
  await addReturn(pool, { saleId: sale.id, cashierId: cashier.id, ownerId: owner.id, state: 'PROCESSED', items: [[item, 1]] });
  await addReturn(pool, { saleId: sale.id, cashierId: cashier.id, ownerId: owner.id, state: 'APPROVED', items: [[item, 1]] });
  await addReturn(pool, { saleId: sale.id, cashierId: cashier.id, ownerId: owner.id, state: 'REJECTED', items: [[item, 5]] });
  assert.equal((await send(body(sale, [[item, 2]]))).status, 201);
  const refused = await send(body(sale, [[item, 2]]));
  isError(refused, 422, 'RETURN_EXCEEDS_SOLD');
  assert.equal(refused.body.error.message, 'Only 1 of Milk can still be returned.');
  assert.deepEqual(refused.body.error.details.items, [{ saleItemId: item, name: 'Milk', requested: 2, left: 1 }]);
  assert.equal((await send(body(sale, [[item, 1]], { }))).status, 201);
  isError(await send(body(sale, [[item, 1]])), 422, 'RETURN_EXCEEDS_SOLD');
});

dbTest('one wrong item refuses the whole request', async () => {
  const sale = await sell();
  const saved = await count('sale_returns');
  isError(await send(body(sale, [[sale.itemIds[0], 1], [sale.itemIds[1], 2]])), 422, 'RETURN_EXCEEDS_SOLD');
  const other = await sell();
  isError(await send(body(sale, [[sale.itemIds[0], 1], [other.itemIds[0], 1]])), 400, 'VALIDATION_ERROR');
  isError(await send(body(sale, [[randomUUID(), 1]])), 400, 'VALIDATION_ERROR');
  assert.equal(await count('sale_returns'), saved);
});

dbTest('10 requests at once for 3 items: exactly 3 succeed', async () => {
  const sale = await sell([[milk, 3, '42.50']]);
  const results = await Promise.all(Array.from({ length: 10 }, (_, index) => send(body(sale, [[sale.itemIds[0], 1]]), index % 2 ? cashier : colleague)));
  assert.equal(results.filter((result) => result.status === 201).length, 3);
  results.filter((result) => result.status !== 201).forEach((result) => isError(result, 422, 'RETURN_EXCEEDS_SOLD'));
});

dbTest('the same request sent 10 times at once makes one return', async () => {
  const sale = await sell();
  const request = body(sale, [[sale.itemIds[0], 2]]);
  const saved = [await count('sale_returns'), await count('audit_log'), await count('outbox_events')];
  const results = await Promise.all(Array.from({ length: 10 }, () => send(request)));
  assert.deepEqual(results.map((result) => result.status).sort(), [...Array(9).fill(200), 201]);
  assert.equal(new Set(results.map((result) => JSON.stringify(result.body))).size, 1);
  assert.deepEqual([await count('sale_returns'), await count('audit_log'), await count('outbox_events')], saved.map((value) => value + 1));
});

dbTest('a used request ID is refused for anything different', async () => {
  const [sale, other] = [await sell(), await sell()];
  const request = body(sale, [[sale.itemIds[0], 1]]);
  assert.equal((await send(request)).status, 201);
  isError(await send({ ...request, reason: 'Another reason' }), 409, 'IDEMPOTENCY_CONFLICT');
  isError(await send({ ...request, items: [{ ...request.items[0], quantity: 2 }] }), 409, 'IDEMPOTENCY_CONFLICT');
  isError(await send({ ...request, items: [{ ...request.items[0], condition: 'DAMAGED' }] }), 409, 'IDEMPOTENCY_CONFLICT');
  isError(await send({ ...request, saleId: other.id, items: [{ ...request.items[0], saleItemId: other.itemIds[0] }] }), 409, 'IDEMPOTENCY_CONFLICT');
  isError(await send(request, colleague), 409, 'IDEMPOTENCY_CONFLICT');
  const twoSales = randomUUID();
  const results = await Promise.all([sale, other].map((each) => send(body(each, [[each.itemIds[1], 1]], { requestId: twoSales }))));
  assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
});

dbTest('only the original shop accepts a return', async () => {
  const sale = await sell();
  isError(await send(body(sale, [[sale.itemIds[0], 1]]), away), 404, 'NOT_FOUND');
  isError(await send(body(sale, [[sale.itemIds[0], 1]], { shopId: shop, branch_id: shop }), away), 404, 'NOT_FOUND');
  const mover = await addUser(pool, 'CASHIER', shop);
  const sold = await sell(undefined, { cashierId: mover.id });
  await pool.query("UPDATE employee_shop_assignments SET ended_at = assigned_at + INTERVAL '1 second' WHERE user_id = $1", [mover.id]);
  isError(await send(body(sold, [[sold.itemIds[0], 1]]), mover), 403, 'NO_ACTIVE_SHOP');
  await pool.query('INSERT INTO employee_shop_assignments (user_id, shop_id) VALUES ($1, $2)', [mover.id, otherShop]);
  isError(await send(body(sold, [[sold.itemIds[0], 1]]), mover), 404, 'NOT_FOUND');
  assert.equal((await send(body(sold, [[sold.itemIds[0], 1]]), colleague)).status, 201, 'a colleague in the original shop can');
});

dbTest('unfinished and unknown sales cannot be returned', async () => {
  const pending = await sell(undefined, { status: 'PENDING' });
  isError(await send(body(pending, [[pending.itemIds[0], 1]])), 404, 'NOT_FOUND');
  isError(await send(body({ id: randomUUID() }, [[randomUUID(), 1]])), 404, 'NOT_FOUND');
});

dbTest('only a cashier with a shop may request', async () => {
  const sale = await sell();
  const request = body(sale, [[sale.itemIds[0], 1]]);
  isError(await send(request, null), 401, 'UNAUTHENTICATED');
  isError(await send(request, owner), 403, 'FORBIDDEN');
  isError(await send(request, await addUser(pool, 'PRODUCT_MANAGER')), 403, 'FORBIDDEN');
  isError(await send(request, await addUser(pool, 'CASHIER')), 403, 'NO_ACTIVE_SHOP');
});

for (const table of ['return_items', 'audit_log', 'outbox_events']) {
  dbTest(`a failure while saving ${table} saves nothing at all`, async (t) => {
    t.mock.method(console, 'error', () => {});
    const sale = await sell();
    const request = body(sale, [[sale.itemIds[0], 1]]);
    const saved = [await count('sale_returns'), await count('return_items'), await count('audit_log'), await count('outbox_events')];
    await pool.query(`CREATE FUNCTION fail_now() RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$;
      CREATE TRIGGER fail_now BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION fail_now()`);
    try {
      isError(await send(request), 500, 'INTERNAL_ERROR');
    } finally {
      await pool.query('DROP FUNCTION fail_now CASCADE');
    }
    assert.deepEqual([await count('sale_returns'), await count('return_items'), await count('audit_log'), await count('outbox_events')], saved);
    assert.equal((await send(request)).status, 201);
  });
}

dbTest('sales history shows the waiting quantity, and the total stays the same', async () => {
  const sale = await sell();
  await send(body(sale, [[sale.itemIds[0], 2]]));
  const { body: shown } = await server.call(cashier, 'GET', `/api/sales/${sale.id}`);
  const line = shown.items.find((item) => item.saleItemId === sale.itemIds[0]);
  assert.deepEqual([line.quantity, line.pendingQuantity, line.returnedQuantity, shown.total], [3, 2, 0, '190.60']);
});

dbTest('lists follow the shop, status and role', async () => {
  const branch = await addShop(pool);
  const user = await addUser(pool, 'CASHIER', branch);
  const sale = await sell([[milk, 9, '10.00']], { shopId: branch, cashierId: user.id });
  const [item] = sale.itemIds;
  for (const state of ['PROCESSED', 'REJECTED', 'REJECTED']) await addReturn(pool, { saleId: sale.id, cashierId: user.id, ownerId: owner.id, state, items: [[item, 1]] });
  const waiting = (await send(body(sale, [[item, 1]]), user)).body;

  const all = (await list({}, user)).body;
  assert.equal(all.returns.length, 4);
  assert.deepEqual(all.returns[0], waiting);
  assert.deepEqual(all.counts, { PENDING: 1, APPROVED: 0, REJECTED: 2, PROCESSED: 1 });
  const rejected = (await list({ status: 'REJECTED' }, user)).body;
  assert.deepEqual([rejected.returns.length, rejected.counts.PENDING, rejected.returns[0].reviewedBy], [2, 1, 'Test OWNER']);
  assert.equal((await list({ shopId: branch }, away)).body.returns.length, 0, 'a cashier cannot ask for another shop');
  isError(await get(waiting.id, away), 404, 'NOT_FOUND');
  assert.equal((await list({ shopId: branch }, owner)).body.returns.length, 4);
  assert.ok((await list({}, owner)).body.counts.PENDING > 1);
  assert.equal((await get(waiting.id, owner)).body.id, waiting.id);
  isError(await list({}, await addUser(pool, 'PRODUCT_MANAGER')), 403, 'FORBIDDEN');
  isError(await list({}, null), 401, 'UNAUTHENTICATED');
  isError(await get(randomUUID(), user), 404, 'NOT_FOUND');
  isError(await get('not-an-id', user), 404, 'NOT_FOUND');
});

dbTest('pages neither repeat nor miss requests', async () => {
  const branch = await addShop(pool);
  const user = await addUser(pool, 'CASHIER', branch);
  const sale = await sell([[milk, 9, '10.00']], { shopId: branch, cashierId: user.id });
  const made = [];
  for (let index = 0; index < 5; index += 1) made.push((await send(body(sale, [[sale.itemIds[0], 1]]), user)).body.id);
  await pool.query("UPDATE sale_returns SET created_at = '2026-10-05T10:00:00.123457Z' WHERE branch_id = $1", [branch]);
  const seen = [];
  let cursor = '';
  do {
    const { body: page } = await list({ limit: 2, ...(cursor && { cursor }) }, user);
    seen.push(...page.returns.map(({ id }) => id));
    cursor = page.nextCursor;
  } while (cursor);
  assert.deepEqual(seen.length, 5);
  assert.deepEqual([...seen].sort(), [...made].sort());
});

dbTest('no answer contains a cost or an internal ID', async () => {
  const sale = await sell();
  const made = await send(body(sale, [[sale.itemIds[0], 1]]));
  const answers = JSON.stringify([made.body, (await get(made.body.id)).body, (await list({}, owner)).body]);
  assert.doesNotMatch(answers, /cost|7\.7777|margin|cognito|requestedById|cursorTime/i);
});

dbTest('bad filters are refused', async () => {
  for (const query of ['status=DONE', 'limit=0', 'cursor=x', 'shopId=1', 'status=PENDING&status=REJECTED']) {
    isError(await server.call(cashier, 'GET', `/api/sales/returns?${query}`), 400, 'VALIDATION_ERROR');
  }
});

test('bad return requests are refused', () => {
  const item = { saleItemId: randomUUID(), quantity: 1, condition: 'RESELLABLE' };
  const good = { requestId: randomUUID(), saleId: randomUUID(), reason: 'Wrong item', itemsReceived: true, items: [item] };
  assert.equal(parseReturn(good).items.length, 1);
  for (const change of [
    { requestId: 'x' }, { saleId: null }, { reason: '   ' }, { reason: 5 }, { reason: 'x'.repeat(301) },
    { itemsReceived: false }, { itemsReceived: 'true' }, { itemsReceived: undefined }, { items: [] }, { items: 'x' }, { items: [null] },
    { items: [item, { ...item, condition: 'DAMAGED' }] }, { items: [{ ...item, condition: 'OTHER' }] }, { items: [{ ...item, condition: undefined }] },
    ...[0, -1, 1.5, '1', null, 1e6].map((quantity) => ({ items: [{ ...item, quantity }] })),
    { items: Array.from({ length: 101 }, () => ({ ...item, saleItemId: randomUUID() })) },
  ]) assert.throws(() => parseReturn({ ...good, ...change }), { code: 'VALIDATION_ERROR' }, JSON.stringify(change).slice(0, 80));
  for (const value of [undefined, null, [], 'x']) assert.throws(() => parseReturn(value), { code: 'VALIDATION_ERROR' });
});
