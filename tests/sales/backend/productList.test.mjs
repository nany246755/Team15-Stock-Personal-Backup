import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSalesApp } from '../../../backend/lambdas/sales/handler/app.js';
import { addProduct, addShop, addUser, makeOverdue, openTestDatabase, startServer } from './support/testDatabase.mjs';

const pool = await openTestDatabase();
const skip = pool ? false : 'Start the test database: npm --prefix backend run testdb:start';
const dbTest = (name, run) => test(name, { skip }, run);

let server; let shop; let otherShop; let cashier; let colleague; let owner;
let milk; let tea; let oil; let archived;
before(async () => {
  if (!pool) return;
  server = await startServer(createSalesApp({ pool, verifyToken: async (sub) => ({ sub }) }));
  [shop, otherShop] = [await addShop(pool), await addShop(pool)];
  cashier = await addUser(pool, 'CASHIER', shop);
  colleague = await addUser(pool, 'CASHIER', otherShop);
  owner = await addUser(pool, 'OWNER');
  await pool.query('UPDATE products SET active = FALSE'); // Only this test's products count.
  milk = await addProduct(pool, shop, 12, { price: '42.50', cost: '33.1000' });
  tea = await addProduct(pool, otherShop, 30, { price: '63.10' }); // no stock row in this shop
  oil = await addProduct(pool, shop, 4, { price: '74.00' });
  archived = await addProduct(pool, shop, 9, { active: false });
  const set = (id, name, sku, barcode, reorder) => pool.query(
    'UPDATE products SET name = $2, sku = $3, barcode = $4, reorder_point = $5 WHERE id = $1', [id, name, sku, barcode, reorder]);
  await set(milk, 'Full cream milk 1 L', 'DAI-001', '1000000000016', 5);
  await set(tea, 'Black tea 250 g', 'PAN-003', '1000000000054', 5);
  await set(oil, 'Sunflower oil 800 ml', 'PAN-002', '1000000000047', 6);
  await set(archived, 'Old soap', 'HOU-009', '1000000000999', 1);
  await pool.query('INSERT INTO inventory_policies (branch_id, product_id, reorder_point) VALUES ($1, $2, 2)', [shop, oil]);
});
after(async () => {
  await server?.close();
  await pool?.end();
});

const list = (query = {}, user = cashier) => server.call(user, 'GET', `/api/sales/products?${new URLSearchParams(query)}`);
const scan = (code, user = cashier) => server.call(user, 'GET', `/api/sales/products/barcode/${encodeURIComponent(code)}`);
const hold = (items, user = cashier) => server.call(user, 'POST', '/api/sales/reservations', {
  requestId: randomUUID(), items: items.map(([productId, quantity]) => ({ productId, quantity })),
});
const isError = (response, httpStatus, code) => {
  assert.equal(response.status, httpStatus, JSON.stringify(response.body));
  assert.equal(response.body.error.code, code);
};

dbTest('a cashier sees active products with price and their own shop\'s stock, never the cost', async () => {
  const response = await list();
  assert.equal(response.status, 200);
  assert.deepEqual(response.body.products.map(({ name, available }) => [name, available]), [
    ['Black tea 250 g', 0], ['Full cream milk 1 L', 12], ['Sunflower oil 800 ml', 4],
  ]);
  const [, first] = response.body.products;
  assert.deepEqual(first, {
    id: milk, barcode: '1000000000016', sku: 'DAI-001', name: 'Full cream milk 1 L', category: 'Test',
    sellingPrice: '42.50', reorderPoint: 5, available: 12,
  });
  assert.equal(JSON.stringify(response.body).toLowerCase().includes('cost'), false);
  assert.equal(response.body.products.find(({ id }) => id === oil).reorderPoint, 2, 'the shop\'s reorder point wins');
});

dbTest('search finds a name or SKU part, or only an exact barcode', async () => {
  const names = async (search) => (await list({ search })).body.products.map(({ sku }) => sku);
  assert.deepEqual(await names('MILK'), ['DAI-001']);
  assert.deepEqual(await names('pan-00'), ['PAN-003', 'PAN-002']);
  assert.deepEqual(await names('1000000000047'), ['PAN-002']);
  assert.deepEqual(await names('100000'), [], 'a few digits of a barcode find nothing');
  assert.deepEqual(await names('soap'), [], 'archived products are never listed');
});

dbTest('a barcode scan finds one product, or says clearly that none has it', async () => {
  const found = await scan('1000000000016');
  assert.equal(found.status, 200);
  assert.deepEqual([found.body.id, found.body.available, found.body.sellingPrice], [milk, 12, '42.50']);
  isError(await scan('9999999999999'), 404, 'NOT_FOUND');
  assert.match((await scan('9999999999999')).body.error.message, /No product has barcode 9999999999999/);
  isError(await scan('1000000000999'), 404, 'NOT_FOUND');
  isError(await scan('abc def'), 400, 'VALIDATION_ERROR');
});

dbTest('live holds count as gone, and an ended hold is counted back', async () => {
  const live = await hold([[milk, 3]]);
  assert.equal(live.status, 201, JSON.stringify(live.body));
  assert.equal((await scan('1000000000016')).body.available, 9);
  await makeOverdue(pool, live.body.id);
  assert.equal((await scan('1000000000016')).body.available, 12, 'an ended hold no longer keeps stock aside');
  assert.equal((await hold([[milk, 12]])).status, 201, 'and all 12 can really be held');
});

dbTest('each cashier sees their own shop only, whatever the request says', async () => {
  const other = await list({ shopId: shop }, colleague);
  assert.deepEqual(other.body.products.map(({ name, available }) => [name, available]), [
    ['Black tea 250 g', 30], ['Full cream milk 1 L', 0], ['Sunflower oil 800 ml', 0],
  ]);
});

dbTest('only a cashier with an open shop is allowed, and bad input is refused', async () => {
  isError(await list({}, null), 401, 'UNAUTHENTICATED');
  isError(await list({}, owner), 403, 'FORBIDDEN');
  isError(await list({}, await addUser(pool, 'PRODUCT_MANAGER')), 403, 'FORBIDDEN');
  isError(await list({}, await addUser(pool, 'CASHIER')), 403, 'NO_ACTIVE_SHOP');
  isError(await list({ search: 'x'.repeat(101) }), 400, 'VALIDATION_ERROR');
  isError(await list({ limit: '500' }), 400, 'VALIDATION_ERROR');
  assert.equal((await list({ limit: '1' })).body.products.length, 1);
});
