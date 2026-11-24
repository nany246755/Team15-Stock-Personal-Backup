import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSalesApp } from '../../../backend/lambdas/sales/handler/app.js';
import { addProduct, addReturn, addSale, addShop, addStock, addUser, makeOverdue, openTestDatabase, startServer } from './support/testDatabase.mjs';

const pool = await openTestDatabase();
const skip = pool ? false : 'Start the test database: npm --prefix backend run testdb:start';
const dbTest = (name, run) => test(name, { skip }, run);

// 01:30 in Cairo (UTC+2 in November) but still the 23rd in UTC, so a wrong timezone gives the wrong day.
const NOW = new Date('2026-11-23T23:30:00Z');

let server; let shop; let otherShop; let cashier; let colleague; let stranger; let owner;
let milk; let tea; let oil; let soap; let policed;
const sale = {};
before(async () => {
  if (!pool) return;
  server = await startServer(createSalesApp({ pool, verifyToken: async (sub) => ({ sub }), clock: () => NOW }));
  [shop, otherShop] = [await addShop(pool), await addShop(pool)];
  await pool.query("UPDATE branches SET name = 'Branch 1 - Nasr City' WHERE id = $1", [shop]);
  cashier = await addUser(pool, 'CASHIER', shop);
  colleague = await addUser(pool, 'CASHIER', shop);
  stranger = await addUser(pool, 'CASHIER', otherShop);
  owner = await addUser(pool, 'OWNER');
  await pool.query("UPDATE app_users SET display_name = 'Ahmed' WHERE id = $1", [cashier.id]);
  await pool.query('UPDATE products SET active = FALSE'); // Only this test's products count.

  milk = await addProduct(pool, shop, 50);
  tea = await addProduct(pool, shop, 40);
  oil = await addProduct(pool, shop, 0); // out of stock
  soap = await addProduct(pool, shop, 3); // low: reorder point 5
  policed = await addProduct(pool, shop, 8); // the shop's own policy says 10, so it is low too
  await addProduct(pool, otherShop, 0); // no row in this shop: out of stock here
  await pool.query("UPDATE products SET name = 'Milk', sku = 'MLK-1' WHERE id = $1", [milk]);
  await pool.query("UPDATE products SET name = 'Soap', sku = 'SOP-1', reorder_point = 5 WHERE id = $1", [soap]);
  await pool.query("UPDATE products SET name = 'Oil', sku = 'OIL-1' WHERE id = $1", [oil]);
  await pool.query('UPDATE products SET reorder_point = 2 WHERE id = $1', [policed]);
  await pool.query('INSERT INTO inventory_policies (branch_id, product_id, reorder_point) VALUES ($1, $2, 10)', [shop, policed]);
  await pool.query('UPDATE products SET reorder_point = 5 WHERE id IN ($1, $2)', [milk, tea]); // plenty, no alert

  const add = (name, values) => addSale(pool, { shopId: shop, cashierId: cashier.id, ...values }).then((made) => { sale[name] = made; });
  await add('justAfterMidnight', { at: '2026-11-23T22:30:00Z', items: [[milk, 2, '42.50']] });
  await add('morning', { at: '2026-11-24T09:00:00Z', method: 'CARD_MACHINE', items: [[tea, 1, '63.10'], [milk, 3, '40.00']] });
  await add('yesterday', { at: '2026-11-23T21:59:00Z', items: [[milk, 1, '42.50']] });
  await add('pending', { at: '2026-11-24T09:30:00Z', status: 'PENDING', items: [[tea, 9, '63.10']] });
  await addSale(pool, { shopId: shop, cashierId: colleague.id, at: '2026-11-24T09:45:00Z', items: [[tea, 2, '63.10']] }).then((made) => { sale.colleague = made; });
  await addSale(pool, { shopId: otherShop, cashierId: stranger.id, at: '2026-11-24T09:50:00Z', items: [[tea, 1, '63.10']] });

  // Returns: one processed today on part of a sale, one refused today, one from yesterday.
  await addReturn(pool, { saleId: sale.morning.id, cashierId: cashier.id, ownerId: owner.id, state: 'PROCESSED', processedAt: NOW, items: [[sale.morning.itemIds[1], 1]] });
  await addReturn(pool, { saleId: sale.justAfterMidnight.id, cashierId: cashier.id, ownerId: owner.id, state: 'PROCESSED', processedAt: NOW, items: [[sale.justAfterMidnight.itemIds[0], 2]] });
  await addReturn(pool, { saleId: sale.yesterday.id, cashierId: cashier.id, ownerId: owner.id, state: 'REJECTED', items: [[sale.yesterday.itemIds[0], 1]] });
  await pool.query("UPDATE sale_returns SET created_at = '2026-11-24T08:00:00Z'");
  await pool.query("UPDATE sale_returns SET created_at = '2026-11-23T08:00:00Z' WHERE sale_id = $1", [sale.justAfterMidnight.id]);
});
after(async () => {
  await server?.close();
  await pool?.end();
});

const dashboard = (user = cashier) => server.call(user, 'GET', '/api/dashboard/cashier');
const hold = (items, user = cashier) => server.call(user, 'POST', '/api/sales/reservations', {
  requestId: randomUUID(), items: items.map(([productId, quantity]) => ({ productId, quantity })),
});
const isError = (response, httpStatus, code) => {
  assert.equal(response.status, httpStatus, JSON.stringify(response.body));
  assert.equal(response.body.error.code, code);
};

dbTest('the header shows who is signed in, their shop and the shop\'s date', async () => {
  const response = await dashboard();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(response.body.cashier, { id: cashier.id, name: 'Ahmed', role: 'CASHIER' });
  assert.deepEqual(response.body.shop, { id: shop, name: 'Branch 1 - Nasr City' });
  assert.deepEqual(response.body.day, { date: '2026-11-24', timezone: 'Africa/Cairo', from: '2026-11-23T22:00:00.000Z', to: '2026-11-24T22:00:00.000Z' });
});

dbTest('today counts only this cashier\'s completed sales in this shop, before refunds', async () => {
  const { today } = (await dashboard()).body;
  // 85.00 just after midnight + 63.10 + 120.00 this morning. Yesterday, pending, a colleague and another shop are left out.
  assert.deepEqual(today, { salesAmount: '268.10', transactions: 2, returns: 1, activeReservations: 0 });
  assert.deepEqual((await dashboard(colleague)).body.today, { salesAmount: '126.20', transactions: 1, returns: 0, activeReservations: 0 });
});

dbTest('recent sales are the shop\'s newest five, with item count, total and return status', async () => {
  const { recentSales } = (await dashboard()).body;
  assert.deepEqual(recentSales.map(({ id, itemCount, total, status }) => [id, itemCount, total, status]), [
    [sale.colleague.id, 2, '126.20', 'COMPLETED'],
    [sale.morning.id, 4, '183.10', 'PARTIALLY_RETURNED'],
    [sale.justAfterMidnight.id, 2, '85.00', 'REFUNDED'],
    [sale.yesterday.id, 1, '42.50', 'COMPLETED'],
  ]);
  assert.equal(recentSales[0].cashierName, 'Test CASHIER');
  assert.equal(recentSales[0].completedAt, '2026-11-24T09:45:00.000Z');
  for (let count = 0; count < 3; count += 1) await addSale(pool, { shopId: shop, cashierId: colleague.id, at: '2026-11-20T09:00:00Z', items: [[tea, 1, '1.00']] });
  assert.equal((await dashboard()).body.recentSales.length, 5);
});

dbTest('nothing about cost or profit is ever sent', async () => {
  const text = JSON.stringify((await dashboard()).body).toLowerCase();
  for (const word of ['cost', 'profit', 'margin']) assert.equal(text.includes(word), false, word);
});

dbTest('stock alerts use the shop\'s reorder point, then the product\'s', async () => {
  const { stockAlerts } = (await dashboard()).body;
  assert.equal(stockAlerts.totalCount, 4);
  const byId = new Map(stockAlerts.items.map((alert) => [alert.productId, alert]));
  assert.deepEqual(byId.get(oil), { productId: oil, name: 'Oil', sku: 'OIL-1', available: 0, reorderPoint: 0, status: 'OUT_OF_STOCK' });
  assert.deepEqual([byId.get(soap).available, byId.get(soap).status], [3, 'LOW_STOCK']);
  assert.deepEqual([byId.get(policed).reorderPoint, byId.get(policed).status], [10, 'LOW_STOCK']);
  assert.equal(byId.has(milk), false);
  assert.deepEqual(stockAlerts.items.map(({ available }) => available), [0, 0, 3, 8], 'emptiest first');
});

dbTest('active reservations are the cashier\'s own live holds, and reserved stock counts as gone', async () => {
  const live = await hold([[soap, 2], [milk, 1]]);
  assert.equal(live.status, 201, JSON.stringify(live.body));
  const overdue = await hold([[milk, 1]]);
  await makeOverdue(pool, overdue.body.id);
  await hold([[milk, 1]], colleague);

  const body = (await dashboard()).body;
  assert.equal(body.today.activeReservations, 1);
  assert.deepEqual(body.reservations.map(({ id, itemCount }) => [id, itemCount]), [[live.body.id, 3]]);
  const [{ createdAt, expiresAt }] = body.reservations;
  assert.equal(Date.parse(expiresAt) - Date.parse(createdAt), 10 * 60 * 1000);
  assert.equal(body.stockAlerts.items.find(({ productId }) => productId === soap).available, 1);

  await server.call(cashier, 'DELETE', `/api/sales/reservations/${live.body.id}`);
  assert.deepEqual((await dashboard()).body.reservations, []);
});

dbTest('only a cashier with an open shop can open it, and only for that shop', async () => {
  isError(await dashboard(null), 401, 'UNAUTHENTICATED');
  isError(await dashboard(owner), 403, 'FORBIDDEN');
  isError(await dashboard(await addUser(pool, 'PRODUCT_MANAGER')), 403, 'FORBIDDEN');
  isError(await dashboard(await addUser(pool, 'CASHIER')), 403, 'NO_ACTIVE_SHOP');
  const other = (await server.call(stranger, 'GET', `/api/dashboard/cashier?shopId=${shop}`)).body;
  assert.equal(other.shop.id, otherShop, 'a shop in the address is ignored');
  assert.equal(other.recentSales.length, 1);
});
