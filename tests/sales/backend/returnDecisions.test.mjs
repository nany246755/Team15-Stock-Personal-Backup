import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSalesApp } from '../../../backend/lambdas/sales/handler/app.js';
import { addProduct, addSale, addShop, addUser, inconsistencies, openTestDatabase, startServer } from './support/testDatabase.mjs';

const pool = await openTestDatabase();
const skip = pool ? false : 'Start the test database: npm --prefix backend run testdb:start';
const dbTest = (name, run) => test(name, { skip }, run);

let server; let shop; let cashier; let owner; let milk; let tea;
before(async () => {
  if (!pool) return;
  server = await startServer(createSalesApp({ pool, verifyToken: async (sub) => ({ sub }) }));
  shop = await addShop(pool);
  cashier = await addUser(pool, 'CASHIER', shop);
  owner = await addUser(pool, 'OWNER');
  milk = await addProduct(pool, shop, 10, { price: '42.50', cost: '30.0000' });
  tea = await addProduct(pool, shop, 5, { price: '60.00', cost: '40.0000' });
});
after(async () => {
  await server?.close();
  await pool?.end();
});

const one = async (sql, values) => (await pool.query(sql, values)).rows[0];
const stockOf = async (productId) => one(
  `SELECT b.on_hand AS shop, g.on_hand AS company, g.moving_average_cost::text AS cost,
          COALESCE((SELECT quantity FROM damaged_stock WHERE location_id = $2 AND product_id = $1), 0) AS damaged
     FROM branch_stock_balances b JOIN stock_balances g ON g.product_id = b.product_id
    WHERE b.branch_id = $2 AND b.product_id = $1`, [productId, shop]);

// A sale of 2 milk (sold at cost 36) and 2 tea, then the cashier asks to return some of it.
async function saleAndRequest(items) {
  const sale = await addSale(pool, { shopId: shop, cashierId: cashier.id, at: new Date().toISOString(), items: [[milk, 2, '42.50', '36.0000'], [tea, 2, '60.00', '40.0000']] });
  const request = await server.call(cashier, 'POST', '/api/sales/returns', {
    requestId: randomUUID(), saleId: sale.id, reason: 'Customer brought it back', itemsReceived: true,
    items: items.map(([index, quantity, condition]) => ({ saleItemId: sale.itemIds[index], quantity, condition })),
  });
  assert.equal(request.status, 201, JSON.stringify(request.body));
  return request.body.id;
}
const approve = (id, body = {}, user = owner) => server.call(user, 'POST', `/api/sales/returns/${id}/approve`, body);
const reject = (id, body, user = owner) => server.call(user, 'POST', `/api/sales/returns/${id}/reject`, body);
const isError = (response, httpStatus, code) => {
  assert.equal(response.status, httpStatus, JSON.stringify(response.body));
  assert.equal(response.body.error.code, code);
};

dbTest('approving puts good items back on the shop shelf and keeps damaged ones apart, all at once', async () => {
  const before = { milk: await stockOf(milk), tea: await stockOf(tea) };
  const id = await saleAndRequest([[0, 2, 'RESELLABLE'], [1, 1, 'DAMAGED']]);
  const response = await approve(id, { decisionReason: 'Checked with the receipt' });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.status, 'PROCESSED');
  assert.equal(response.body.reviewedBy, 'Test OWNER');
  assert.equal(response.body.decisionReason, 'Checked with the receipt');
  assert.ok(response.body.processedAt);

  const milkNow = await stockOf(milk);
  assert.equal(milkNow.shop, before.milk.shop + 2);
  assert.equal(milkNow.company, before.milk.company + 2);
  // 10 units at 30.0000 plus 2 back at their sale cost 36.0000: (300 + 72) / 12 = 31.0000
  assert.equal(milkNow.cost, '31.0000');
  const teaNow = await stockOf(tea);
  assert.deepEqual([teaNow.shop, teaNow.company, teaNow.damaged], [before.tea.shop, before.tea.company, 1], 'damaged tea is not for sale');

  const movements = (await pool.query('SELECT movement_type, quantity_delta FROM stock_movements WHERE reference_id = $1', [id])).rows;
  assert.deepEqual(movements, [{ movement_type: 'RETURN', quantity_delta: 2 }]);
  const damagedMoves = (await pool.query('SELECT movement_kind, quantity_delta FROM damaged_stock_movements WHERE reference_id = $1', [id])).rows;
  assert.deepEqual(damagedMoves, [{ movement_kind: 'RETURN_ACCEPTED', quantity_delta: 1 }]);
  const restocked = (await pool.query('SELECT condition, restock_quantity, restock_branch_id FROM return_items WHERE sale_return_id = $1 ORDER BY condition', [id])).rows;
  assert.deepEqual(restocked, [{ condition: 'DAMAGED', restock_quantity: 0, restock_branch_id: null }, { condition: 'RESELLABLE', restock_quantity: 2, restock_branch_id: shop }]);
  assert.deepEqual(await inconsistencies(pool), [], 'shop and company stock still agree');
  assert.ok(await one("SELECT 1 FROM audit_log WHERE entity_id = $1 AND operation = 'RETURN_PROCESSED'", [id]));
  assert.ok(await one("SELECT 1 FROM outbox_events WHERE aggregate_id = $1 AND event_type = 'ReturnProcessed'", [id]));
});

dbTest('the sale history shows the return, and the profit report counts it this month', async () => {
  const id = await saleAndRequest([[0, 1, 'RESELLABLE']]);
  await approve(id);
  const saleId = (await one('SELECT sale_id FROM sale_returns WHERE id = $1', [id])).sale_id;
  const sale = (await server.call(cashier, 'GET', `/api/sales/${saleId}`)).body;
  assert.equal(sale.items.find(({ productId }) => productId === milk).returnedQuantity, 1);
  const month = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }).slice(0, 7);
  const report = (await server.call(owner, 'GET', `/api/sales/reports/overview?month=${month}`)).body;
  assert.ok(Number(report.summary.returns) >= 42.5);
});

dbTest('rejecting needs a reason and changes no stock', async () => {
  const id = await saleAndRequest([[0, 1, 'RESELLABLE']]);
  const before = await stockOf(milk);
  isError(await reject(id, {}), 400, 'VALIDATION_ERROR');
  isError(await reject(id, { decisionReason: '   ' }), 400, 'VALIDATION_ERROR');
  const response = await reject(id, { decisionReason: 'The item was used' });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.deepEqual([response.body.status, response.body.decisionReason, response.body.processedAt], ['REJECTED', 'The item was used', null]);
  assert.deepEqual(await stockOf(milk), before);
});

dbTest('a request is decided once, and the second decision is refused', async () => {
  const id = await saleAndRequest([[0, 1, 'RESELLABLE']]);
  assert.equal((await approve(id)).status, 200);
  const shelf = (await stockOf(milk)).shop;
  isError(await approve(id), 409, 'INVALID_STATE');
  isError(await reject(id, { decisionReason: 'Too late' }), 409, 'INVALID_STATE');
  assert.equal((await stockOf(milk)).shop, shelf, 'approving twice never restocks twice');
});

dbTest('two Owners approving at the same moment restock only once', async () => {
  const id = await saleAndRequest([[1, 1, 'RESELLABLE']]);
  const shelf = (await stockOf(tea)).shop;
  const results = await Promise.all([approve(id), approve(id)]);
  assert.deepEqual(results.map(({ status }) => status).sort(), [200, 409]);
  assert.equal((await stockOf(tea)).shop, shelf + 1);
});

dbTest('only the Owner can decide', async () => {
  const id = await saleAndRequest([[0, 1, 'RESELLABLE']]);
  isError(await approve(id, {}, cashier), 403, 'FORBIDDEN');
  isError(await reject(id, { decisionReason: 'x' }, cashier), 403, 'FORBIDDEN');
  isError(await approve(id, {}, await addUser(pool, 'PRODUCT_MANAGER')), 403, 'FORBIDDEN');
  isError(await approve(id, {}, null), 401, 'UNAUTHENTICATED');
  isError(await approve(randomUUID()), 404, 'NOT_FOUND');
  isError(await approve('not-an-id'), 404, 'NOT_FOUND');
  isError(await approve(id, { decisionReason: 'x'.repeat(301) }), 400, 'VALIDATION_ERROR');
  const waiting = (await server.call(owner, 'GET', '/api/sales/returns?status=PENDING')).body;
  assert.ok(waiting.returns.some((item) => item.id === id), 'the Owner sees waiting requests from every shop');
});
