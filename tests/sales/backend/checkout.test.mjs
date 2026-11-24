import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSalesApp } from '../../../backend/lambdas/sales/handler/app.js';
import { parseCheckout } from '../../../backend/lambdas/sales/models/checkout.js';
import {
  addProduct, addShop, addUser, inconsistencies, makeOverdue, openTestDatabase, shopStock, startServer, status,
} from './support/testDatabase.mjs';

const pool = await openTestDatabase();
const skip = pool ? false : 'Start the test database: npm --prefix backend run testdb:start';
const dbTest = (name, run) => test(name, { skip }, run);

let server; let shop; let cashier;
before(async () => {
  if (!pool) return;
  server = await startServer(createSalesApp({ pool, verifyToken: async (sub) => ({ sub }) }));
  shop = await addShop(pool);
  cashier = await addUser(pool, 'CASHIER', shop);
});
after(async () => {
  await server?.close();
  await pool?.end();
});

const rows = async (sql, values) => (await pool.query(sql, values)).rows;
const count = async (table) => Number((await rows(`SELECT COUNT(*) AS n FROM ${table}`))[0].n);

async function hold(items, user = cashier) {
  const { status: code, body } = await server.call(user, 'POST', '/api/sales/reservations', {
    requestId: randomUUID(), items: items.map(([productId, quantity]) => ({ productId, quantity })),
  });
  assert.equal(code, 201, JSON.stringify(body));
  return body.id;
}
const request = (reservationId, prices, extra = {}) => ({
  requestId: randomUUID(), reservationId, paymentMethod: 'CASH', paymentConfirmed: true,
  prices: prices.map(([productId, unitPrice]) => ({ productId, unitPrice })), ...extra,
});
const pay = (body, user = cashier) => server.call(user, 'POST', '/api/sales/checkout', body);
const isError = (response, httpStatus, code) => {
  assert.equal(response.status, httpStatus, JSON.stringify(response.body));
  assert.equal(response.body.error.code, code);
};

dbTest('a checkout saves the sale, lowers stock and writes every record', async () => {
  const milk = await addProduct(pool, shop, 10, { price: '42.50', cost: '33.1234' });
  const rice = await addProduct(pool, shop, 3, { price: '89.95', cost: '66.4000' });
  const holdId = await hold([[milk, 2], [rice, 1]]);
  const body = request(holdId, [[milk, '42.50'], [rice, 89.95]], { paymentMethod: 'CARD_MACHINE', externalPaymentReference: ' APPR-1 ' });
  const response = await pay(body);
  assert.equal(response.status, 201, JSON.stringify(response.body));
  const sale = response.body;
  assert.equal(sale.total, '174.95');
  assert.deepEqual([sale.shopId, sale.paymentMethod, sale.externalPaymentReference, sale.cashierName], [shop, 'CARD_MACHINE', 'APPR-1', 'Test CASHIER']);
  assert.ok(Math.abs(Date.parse(sale.completedAt) - Date.now()) < 5000);
  assert.deepEqual(new Map(sale.items.map((item) => [item.productId, [item.quantity, item.unitPrice]])), new Map([[milk, [2, '42.50']], [rice, [1, '89.95']]]));

  const [saved] = await rows('SELECT * FROM sales WHERE id = $1', [sale.id]);
  assert.deepEqual(
    [saved.status, saved.payment_status, saved.branch_id, saved.cashier_id, saved.reservation_id, saved.request_id],
    ['COMPLETED', 'CONFIRMED', shop, cashier.id, holdId, body.requestId],
  );
  assert.ok(saved.completed_at);
  const items = await rows('SELECT product_id, unit_sale_price, unit_cost_at_sale FROM sale_items WHERE sale_id = $1', [sale.id]);
  assert.deepEqual(new Map(items.map((item) => [item.product_id, [item.unit_sale_price, item.unit_cost_at_sale]])), new Map([[milk, ['42.50', '33.1234']], [rice, ['89.95', '66.4000']]]));

  assert.deepEqual([await shopStock(pool, shop, milk), await shopStock(pool, shop, rice)], [[8, 0], [2, 0]]);
  assert.deepEqual(await inconsistencies(pool), []);
  assert.equal(await status(pool, holdId), 'COMMITTED');
  const movements = await rows('SELECT product_id, branch_id, movement_type, quantity_delta, actor_id FROM stock_movements WHERE reference_id = $1', [sale.id]);
  assert.deepEqual(new Map(movements.map((row) => [row.product_id, [row.branch_id, row.movement_type, row.quantity_delta, row.actor_id]])), new Map([[milk, [shop, 'SALE', -2, cashier.id]], [rice, [shop, 'SALE', -1, cashier.id]]]));
  const [audit] = await rows('SELECT * FROM audit_log WHERE entity_id = $1', [sale.id]);
  assert.deepEqual([audit.operation, audit.actor_id, audit.branch_id, audit.metadata], ['SALE_COMPLETED', cashier.id, shop, { total: '174.95', paymentMethod: 'CARD_MACHINE' }]);
  const [event] = await rows('SELECT * FROM outbox_events WHERE aggregate_id = $1', [sale.id]);
  assert.deepEqual([event.event_type, event.branch_id, event.published_at, event.payload.saleId], ['SaleCompleted', shop, null, sale.id]);
  assert.deepEqual(new Map(event.payload.lines.map((line) => [line.productId, line.quantity])), new Map([[milk, 2], [rice, 1]]));
});

dbTest('the cashier never receives a cost', async () => {
  const product = await addProduct(pool, shop, 5, { cost: '7.7777' });
  const response = await pay(request(await hold([[product, 1]]), [[product, '10.00']]));
  assert.doesNotMatch(JSON.stringify(response.body), /cost|7\.7777/i);
});

dbTest('later price and cost changes never alter the sale', async () => {
  const product = await addProduct(pool, shop, 5);
  const body = request(await hold([[product, 1]]), [[product, '10.00']]);
  const { body: sale } = await pay(body);
  await pool.query('UPDATE products SET selling_price = 99 WHERE id = $1', [product]);
  await pool.query('UPDATE stock_balances SET moving_average_cost = 88 WHERE product_id = $1', [product]);
  const again = await pay(body);
  assert.equal(again.status, 200);
  assert.deepEqual(again.body, sale);
  const [item] = await rows('SELECT unit_sale_price, unit_cost_at_sale FROM sale_items WHERE sale_id = $1', [sale.id]);
  assert.deepEqual(item, { unit_sale_price: '10.00', unit_cost_at_sale: '6.0000' });
});

dbTest('the same checkout sent 10 times at once makes one sale', async () => {
  const product = await addProduct(pool, shop, 5);
  const body = request(await hold([[product, 2]]), [[product, '10.00']]);
  const before10 = [await count('sales'), await count('audit_log'), await count('outbox_events'), await count('stock_movements')];
  const results = await Promise.all(Array.from({ length: 10 }, () => pay(body)));
  assert.deepEqual(results.map((result) => result.status).sort(), [...Array(9).fill(200), 201]);
  assert.equal(new Set(results.map((result) => result.body.id)).size, 1);
  assert.deepEqual(await shopStock(pool, shop, product), [3, 0]);
  assert.deepEqual([await count('sales'), await count('audit_log'), await count('outbox_events'), await count('stock_movements')], before10.map((value) => value + 1));
});

dbTest('one hold can be sold only once, even with different request IDs at once', async () => {
  const product = await addProduct(pool, shop, 5);
  const holdId = await hold([[product, 1]]);
  const results = await Promise.all(Array.from({ length: 6 }, () => pay(request(holdId, [[product, '10.00']]))));
  assert.equal(results.filter((result) => result.status === 201).length, 1);
  results.filter((result) => result.status !== 201).forEach((result) => isError(result, 409, 'INVALID_STATE'));
  assert.deepEqual(await shopStock(pool, shop, product), [4, 0]);
});

dbTest('one request ID cannot be used for two baskets or another payment', async () => {
  const product = await addProduct(pool, shop, 9);
  const [first, second] = [await hold([[product, 1]]), await hold([[product, 1]])];
  const body = request(first, [[product, '10.00']]);
  const results = await Promise.all([pay(body), pay({ ...body, reservationId: second })]);
  assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
  isError(results.find((result) => result.status === 409), 409, 'IDEMPOTENCY_CONFLICT');
  const winner = results[0].status === 201 ? first : second;
  isError(await pay({ ...body, reservationId: winner, paymentMethod: 'CARD_MACHINE' }), 409, 'IDEMPOTENCY_CONFLICT');
  assert.deepEqual(await shopStock(pool, shop, product), [8, 1]);
});

dbTest('checkout and release at the same moment: only one wins', async () => {
  for (let round = 0; round < 15; round += 1) {
    const product = await addProduct(pool, shop, 2);
    const holdId = await hold([[product, 2]]);
    const [sold, released] = await Promise.all([
      pay(request(holdId, [[product, '10.00']])),
      server.call(cashier, 'DELETE', `/api/sales/reservations/${holdId}`),
    ]);
    if (sold.status === 201) {
      isError(released, 409, 'INVALID_STATE');
      assert.deepEqual(await shopStock(pool, shop, product), [0, 0]);
    } else {
      isError(sold, 409, 'RESERVATION_EXPIRED');
      assert.equal(released.status, 204);
      assert.deepEqual(await shopStock(pool, shop, product), [2, 0]);
    }
  }
  assert.deepEqual(await inconsistencies(pool), []);
});

dbTest('an overdue hold cannot be sold, and its stock can be taken by others', async () => {
  const product = await addProduct(pool, shop, 2);
  const holdId = await hold([[product, 2]]);
  await makeOverdue(pool, holdId);
  isError(await pay(request(holdId, [[product, '10.00']])), 409, 'RESERVATION_EXPIRED');
  assert.deepEqual(await shopStock(pool, shop, product), [2, 2]);
  const next = await hold([[product, 2]]);
  isError(await pay(request(holdId, [[product, '10.00']])), 409, 'RESERVATION_EXPIRED');
  assert.equal((await pay(request(next, [[product, '10.00']]))).status, 201);
  assert.deepEqual(await shopStock(pool, shop, product), [0, 0]);
});

dbTest('taking over an overdue hold while it is being sold never oversells', async () => {
  for (let round = 0; round < 10; round += 1) {
    const product = await addProduct(pool, shop, 1);
    const holdId = await hold([[product, 1]]);
    await makeOverdue(pool, holdId);
    const [sold] = await Promise.all([
      pay(request(holdId, [[product, '10.00']])),
      server.call(cashier, 'POST', '/api/sales/reservations', { requestId: randomUUID(), items: [{ productId: product, quantity: 1 }] }),
    ]);
    isError(sold, 409, 'RESERVATION_EXPIRED');
    const [onHand, held] = await shopStock(pool, shop, product);
    assert.ok(onHand === 1 && held === 1);
  }
});

dbTest('a changed price stops the sale until the cashier accepts it', async () => {
  const product = await addProduct(pool, shop, 5);
  const holdId = await hold([[product, 1]]);
  const body = request(holdId, [[product, '10.00']]);
  await pool.query('UPDATE products SET selling_price = 12.5 WHERE id = $1', [product]);
  const refused = await pay(body);
  isError(refused, 409, 'PRICE_CHANGED');
  assert.deepEqual(refused.body.error.details.items.map(({ productId, unitPrice }) => [productId, unitPrice]), [[product, '12.50']]);
  assert.equal(await status(pool, holdId), 'ACTIVE');
  const accepted = await pay({ ...body, prices: [{ productId: product, unitPrice: '12.50' }] });
  assert.equal(accepted.status, 201);
  assert.equal(accepted.body.total, '12.50');
});

dbTest('a missing price line is treated as a price the cashier did not see', async () => {
  const [a, b] = [await addProduct(pool, shop, 5), await addProduct(pool, shop, 5)];
  isError(await pay(request(await hold([[a, 1], [b, 1]]), [[a, '10.00']])), 409, 'PRICE_CHANGED');
});

dbTest('a product archived during the hold stops the sale', async () => {
  const product = await addProduct(pool, shop, 5);
  const holdId = await hold([[product, 1]]);
  await pool.query('UPDATE products SET active = FALSE WHERE id = $1', [product]);
  isError(await pay(request(holdId, [[product, '10.00']])), 422, 'PRODUCT_NOT_AVAILABLE');
  assert.deepEqual(await shopStock(pool, shop, product), [5, 1]);
});

dbTest('only the cashier who holds the basket, in the same shop, can sell it', async () => {
  const product = await addProduct(pool, shop, 5);
  const holdId = await hold([[product, 1]]);
  const body = request(holdId, [[product, '10.00']]);
  isError(await pay(body, await addUser(pool, 'CASHIER', shop)), 404, 'NOT_FOUND');
  isError(await pay(body, await addUser(pool, 'OWNER')), 403, 'FORBIDDEN');
  isError(await pay(body, await addUser(pool, 'PRODUCT_MANAGER')), 403, 'FORBIDDEN');
  isError(await pay(body, null), 401, 'UNAUTHENTICATED');
  isError(await pay(request(randomUUID(), [[product, '10.00']])), 404, 'NOT_FOUND');

  const mover = await addUser(pool, 'CASHIER', shop);
  const moved = await hold([[product, 1]], mover);
  await pool.query("UPDATE employee_shop_assignments SET ended_at = assigned_at + INTERVAL '1 second' WHERE user_id = $1", [mover.id]);
  isError(await pay(request(moved, [[product, '10.00']]), mover), 403, 'NO_ACTIVE_SHOP');
  await pool.query('INSERT INTO employee_shop_assignments (user_id, shop_id) VALUES ($1, $2)', [mover.id, await addShop(pool)]);
  isError(await pay(request(moved, [[product, '10.00']]), mover), 409, 'INVALID_STATE');
  assert.deepEqual(await shopStock(pool, shop, product), [5, 2]);
});

for (const table of ['sale_items', 'stock_movements', 'audit_log', 'outbox_events']) {
  dbTest(`a failure while saving ${table} saves nothing at all`, async (t) => {
    t.mock.method(console, 'error', () => {});
    const product = await addProduct(pool, shop, 5);
    const body = request(await hold([[product, 2]]), [[product, '10.00']]);
    const saved = [await count('sales'), await count('sale_items'), await count('stock_movements'), await count('audit_log'), await count('outbox_events')];
    await pool.query(`CREATE FUNCTION fail_now() RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$;
      CREATE TRIGGER fail_now BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION fail_now()`);
    try {
      isError(await pay(body), 500, 'INTERNAL_ERROR');
    } finally {
      await pool.query('DROP FUNCTION fail_now CASCADE');
    }
    assert.deepEqual([await count('sales'), await count('sale_items'), await count('stock_movements'), await count('audit_log'), await count('outbox_events')], saved);
    assert.deepEqual(await shopStock(pool, shop, product), [5, 2]);
    assert.equal(await status(pool, body.reservationId), 'ACTIVE');
    assert.equal((await pay(body)).status, 201, 'the same request works after the failure');
  });
}

dbTest('40 cashier requests for 10 items: exactly 10 sold, stock ends at zero', async () => {
  const product = await addProduct(pool, shop, 10);
  const sold = await Promise.all(Array.from({ length: 40 }, async () => {
    const held = await server.call(cashier, 'POST', '/api/sales/reservations', { requestId: randomUUID(), items: [{ productId: product, quantity: 1 }] });
    if (held.status !== 201) return 'refused';
    return (await pay(request(held.body.id, [[product, '10.00']]))).status;
  }));
  assert.equal(sold.filter((result) => result === 201).length, 10);
  assert.equal(sold.filter((result) => result === 'refused').length, 30);
  assert.deepEqual(await shopStock(pool, shop, product), [0, 0]);
  assert.deepEqual(await inconsistencies(pool), []);
});

test('bad checkout requests are refused', () => {
  const [a, b, product] = [randomUUID(), randomUUID(), randomUUID()];
  const good = { requestId: a, reservationId: b, paymentMethod: 'CARD_MACHINE', paymentConfirmed: true, prices: [{ productId: product, unitPrice: '10.00' }] };
  assert.equal(parseCheckout(good).externalPaymentReference, null);
  assert.equal(parseCheckout({ ...good, externalPaymentReference: '  ' }).externalPaymentReference, null);
  assert.equal(parseCheckout({ ...good, paymentMethod: 'CASH', externalPaymentReference: 'ignored' }).externalPaymentReference, null);
  const line = good.prices[0];
  for (const change of [
    { requestId: 'x' }, { reservationId: undefined }, { paymentMethod: 'ONLINE' }, { paymentMethod: undefined },
    { paymentConfirmed: false }, { paymentConfirmed: 'true' }, { prices: [] }, { prices: 'x' }, { prices: [null] },
    { prices: [{ ...line, unitPrice: '-1' }] }, { prices: [{ ...line, unitPrice: '1e3' }] }, { prices: [{ ...line, unitPrice: '1.999' }] }, { prices: [{ productId: product }] },
    { externalPaymentReference: '4111 1111 1111 1111' }, { externalPaymentReference: '4111-1111-1111-1111' },
    { externalPaymentReference: 'x'.repeat(41) }, { externalPaymentReference: 5 },
  ]) assert.throws(() => parseCheckout({ ...good, ...change }), { code: 'VALIDATION_ERROR' }, JSON.stringify(change));
  for (const body of [undefined, null, [], 'x']) assert.throws(() => parseCheckout(body), { code: 'VALIDATION_ERROR' });
});
