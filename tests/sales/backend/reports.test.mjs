import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createSalesApp } from '../../../backend/lambdas/sales/handler/app.js';
import { parseMonthQuery, parseTrendsQuery, toCsv, toSummary } from '../../../backend/lambdas/sales/models/report.js';
import { addProduct, addReturn, addSale, addShop, addUser, openTestDatabase, startServer } from './support/testDatabase.mjs';

const pool = await openTestDatabase();
const skip = pool ? false : 'Start the test database: npm --prefix backend run testdb:start';
const dbTest = (name, run) => test(name, { skip }, run);

let server; let owner; let milk; let tea; let now = new Date('2026-12-15T10:00:00Z');
before(async () => {
  if (!pool) return;
  server = await startServer(createSalesApp({ pool, verifyToken: async (sub) => ({ sub }), clock: () => now }));
  owner = await addUser(pool, 'OWNER');
  [milk, tea] = [await addProduct(pool), await addProduct(pool)];
  await pool.query("UPDATE products SET name = 'Milk', sku = 'MLK-1' WHERE id = $1", [milk]);
  await pool.query("UPDATE products SET name = 'Tea', sku = 'TEA-1' WHERE id = $1", [tea]);
});
after(async () => {
  await server?.close();
  await pool?.end();
});

const call = (path, query = {}, user = owner) => server.call(user, 'GET', `/api/sales/reports/${path}?${new URLSearchParams(query)}`);
async function shopWithCashier() {
  const shopId = await addShop(pool);
  const cashier = await addUser(pool, 'CASHIER', shopId);
  return {
    shopId,
    cashier,
    sell: (at, items, values = {}) => addSale(pool, { shopId, cashierId: cashier.id, at, items, ...values }),
    giveBack: (sale, items, processedAt, state = 'PROCESSED') =>
      addReturn(pool, { saleId: sale.id, cashierId: cashier.id, ownerId: owner.id, state, items, processedAt }),
    overview: async (month) => {
      const response = await call('overview', { month, shopId });
      assert.equal(response.status, 200, JSON.stringify(response.body));
      return response.body;
    },
  };
}
const isError = (response, httpStatus, code) => {
  assert.equal(response.status, httpStatus, JSON.stringify(response.body));
  assert.equal(response.body.error.code, code);
};
const cents = (value) => Math.round(Number(value) * 100);

dbTest('gross profit comes from the saved price and cost', async () => {
  const { sell, overview } = await shopWithCashier();
  await sell('2026-10-10T10:00:00Z', [[milk, 2, '42.50', '33.1234'], [tea, 1, '63.10', '44.1500']]);
  await pool.query('UPDATE products SET selling_price = 999');
  await pool.query('UPDATE stock_balances SET moving_average_cost = 888');
  assert.deepEqual((await overview('2026-10')).summary, {
    sales: '148.10', returns: '0.00', netSales: '148.10', costSold: '110.40', costReturned: '0.00', cost: '110.40',
    grossProfit: '37.70', margin: '25.46', unitsSold: 3, unitsReturned: 0, damagedCost: '0.00',
  });
});

dbTest('four-decimal costs are added up exactly and rounded once', async () => {
  const { sell, overview } = await shopWithCashier();
  for (let index = 0; index < 30; index += 1) await sell('2026-10-10T10:00:00Z', [[milk, 1, '0.01', '0.0033']]);
  const { summary } = await overview('2026-10');
  assert.deepEqual([summary.netSales, summary.cost, summary.grossProfit], ['0.30', '0.10', '0.20']);
});

dbTest('October sale returned in November: October stays, November drops', async () => {
  const { sell, giveBack, overview } = await shopWithCashier();
  const sale = await sell('2026-10-10T10:00:00Z', [[milk, 2, '10.00', '6.0000']]);
  const october = (await overview('2026-10')).summary;
  await giveBack(sale, [[sale.itemIds[0], 1]], '2026-11-03T09:00:00Z');
  assert.deepEqual((await overview('2026-10')).summary, october);
  const { summary } = await overview('2026-11');
  assert.deepEqual([summary.netSales, summary.cost, summary.grossProfit, summary.unitsReturned, summary.margin], ['-10.00', '-6.00', '-4.00', 1, null]);
});

dbTest('only processed returns count, and each only once', async () => {
  const { sell, giveBack, overview } = await shopWithCashier();
  const sale = await sell('2026-10-10T10:00:00Z', [[milk, 9, '10.00', '6.0000']]);
  const [item] = sale.itemIds;
  for (const state of ['PENDING', 'APPROVED', 'REJECTED']) await giveBack(sale, [[item, 1]], '2026-10-11T10:00:00Z', state);
  assert.equal((await overview('2026-10')).summary.grossProfit, '36.00');
  await giveBack(sale, [[item, 2]], '2026-10-12T10:00:00Z');
  const { summary } = await overview('2026-10');
  assert.deepEqual([summary.returns, summary.costReturned, summary.grossProfit, summary.unitsSold, summary.unitsReturned], ['20.00', '12.00', '28.00', 9, 2]);
});

dbTest('the cost of damaged and expired returns is shown apart', async () => {
  const { sell, giveBack, overview } = await shopWithCashier();
  const sale = await sell('2026-10-10T10:00:00Z', [[milk, 5, '10.00', '6.0000'], [tea, 5, '20.00', '9.5000']]);
  const [milkItem, teaItem] = sale.itemIds;
  await giveBack(sale, [[milkItem, 1, 'DAMAGED'], [teaItem, 1, 'EXPIRED']], '2026-10-12T10:00:00Z');
  await giveBack(sale, [[milkItem, 1, 'RESELLABLE']], '2026-10-12T10:00:00Z');
  const { summary } = await overview('2026-10');
  assert.deepEqual([summary.damagedCost, summary.costReturned, summary.grossProfit], ['15.50', '21.50', '54.00']);
});

dbTest('unfinished sales never count', async () => {
  const { sell, overview } = await shopWithCashier();
  await sell('2026-10-10T10:00:00Z', [[milk, 1, '10.00']], { status: 'PENDING' });
  await sell('2026-10-10T10:00:00Z', [[milk, 1, '10.00']], { status: 'CANCELLED' });
  assert.equal((await overview('2026-10')).summary.sales, '0.00');
});

dbTest('months follow the shop timezone, in winter and summer', async () => {
  const { sell, overview } = await shopWithCashier();
  await sell('2026-10-31T21:59:59Z', [[milk, 1, '1.00', '0']]);
  await sell('2026-10-31T22:00:00Z', [[milk, 1, '2.00', '0']]);
  await sell('2026-06-30T20:59:59Z', [[milk, 1, '4.00', '0']]);
  await sell('2026-06-30T21:00:00Z', [[milk, 1, '8.00', '0']]);
  const sales = {};
  for (const month of ['2026-06', '2026-07', '2026-10', '2026-11']) sales[month] = (await overview(month)).summary.sales;
  assert.deepEqual(sales, { '2026-06': '4.00', '2026-07': '8.00', '2026-10': '1.00', '2026-11': '2.00' });
});

dbTest('a finished month is compared with the whole month before', async () => {
  const { sell, overview } = await shopWithCashier();
  now = new Date('2026-12-15T10:00:00Z');
  await sell('2026-09-30T20:30:00Z', [[milk, 1, '5.00', '0']]);
  const { previous } = await overview('2026-10');
  assert.deepEqual([previous.from, previous.to, previous.summary.sales], ['2026-08-31T21:00:00.000Z', '2026-09-30T21:00:00.000Z', '5.00']);
});

dbTest('a running month is compared with the same part of the month before', async () => {
  const { sell, overview } = await shopWithCashier();
  now = new Date('2026-11-22T16:00:00Z');
  await sell('2026-10-22T14:59:59Z', [[milk, 1, '5.00', '0']]);
  await sell('2026-10-22T15:00:00Z', [[milk, 1, '50.00', '0']]);
  const { previous } = await overview('2026-11');
  assert.deepEqual([previous.from, previous.to, previous.summary.sales], ['2026-09-30T21:00:00.000Z', '2026-10-22T15:00:00.000Z', '5.00'], '18:00 in both months, although the clock changed');
  now = new Date('2026-03-31T10:00:00Z');
  assert.equal((await overview('2026-03')).previous.to, '2026-02-28T22:00:00.000Z', 'February has no 31st');
  now = new Date('2027-01-10T10:00:00Z');
  assert.equal((await overview('2027-01')).previous.from, '2026-11-30T22:00:00.000Z', 'the month before January is December');
});

dbTest('shops, products and months add up to the total', async () => {
  const [one, two] = [await shopWithCashier(), await shopWithCashier()];
  const sale = await one.sell('2028-05-05T10:00:00Z', [[milk, 3, '42.50', '33.1234'], [tea, 2, '63.10', '44.1511']]);
  await two.sell('2028-05-06T10:00:00Z', [[milk, 7, '40.00', '31.9999']]);
  await one.giveBack(sale, [[sale.itemIds[0], 1, 'DAMAGED']], '2028-05-07T10:00:00Z');
  const all = (await call('overview', { month: '2028-05' })).body;
  const active = all.shops.filter((shop) => shop.summary.unitsSold > 0);
  assert.deepEqual(active.map((shop) => shop.id).sort(), [one.shopId, two.shopId].sort());
  const add = (rows, key) => rows.reduce((sum, row) => sum + cents(row[key]), 0);
  const { products } = (await call('products', { month: '2028-05' })).body;
  for (const key of ['sales', 'returns', 'netSales']) {
    assert.equal(add(active.map((shop) => shop.summary), key), cents(all.summary[key]), key);
    assert.equal(add(products, key), cents(all.summary[key]), key);
  }
  assert.ok(Math.abs(add(products, 'grossProfit') - cents(all.summary.grossProfit)) <= products.length);
  assert.deepEqual(products.map(({ name, unitsSold, unitsReturned }) => [name, unitsSold, unitsReturned]), [['Milk', 10, 1], ['Tea', 2, 0]]);
  const { months } = (await call('trends', { endMonth: '2028-05' })).body;
  assert.deepEqual(months.at(-1), { month: '2028-05', ...all.summary });
  const single = (await call('overview', { month: '2028-05', shopId: two.shopId })).body;
  assert.equal(single.summary.unitsSold, 7);
  assert.equal(single.shops.filter((shop) => shop.summary.unitsSold > 0).length, 2, 'the shop comparison stays complete');
  assert.deepEqual((await call('products', { month: '2028-05', shopId: two.shopId })).body.products.map(({ name }) => name), ['Milk']);
  assert.ok(all.shops.every((shop) => shop.name !== 'Central Warehouse'));
});

dbTest('trends include empty months, cross a year and follow the timezone', async () => {
  const { shopId, sell } = await shopWithCashier();
  await sell('2026-12-31T22:30:00Z', [[milk, 1, '3.00', '0']]);
  await sell('2026-11-15T10:00:00Z', [[milk, 1, '1.00', '0']]);
  await sell('2026-10-31T21:00:00Z', [[milk, 1, '9.00', '0']]);
  const { body } = await call('trends', { endMonth: '2027-01', count: 3, shopId });
  assert.deepEqual(body.months.map(({ month, sales }) => [month, sales]), [['2026-11', '1.00'], ['2026-12', '0.00'], ['2027-01', '3.00']]);
  assert.equal((await call('trends', { endMonth: '2027-01', shopId })).body.months.length, 6);
});

dbTest('only the Owner can open any report', async () => {
  const { cashier } = await shopWithCashier();
  const manager = await addUser(pool, 'PRODUCT_MANAGER');
  for (const path of ['overview', 'products', 'export']) {
    isError(await call(path, { month: '2026-10' }, cashier), 403, 'FORBIDDEN');
    isError(await call(path, { month: '2026-10' }, manager), 403, 'FORBIDDEN');
    isError(await call(path, { month: '2026-10' }, null), 401, 'UNAUTHENTICATED');
  }
  isError(await call('trends', { endMonth: '2026-10' }, cashier), 403, 'FORBIDDEN');
  await pool.query('UPDATE app_users SET is_active = FALSE WHERE id = $1', [manager.id]);
  isError(await call('overview', { month: '2026-10' }, manager), 403, 'FORBIDDEN');
});

dbTest('the CSV is a file that Excel can open safely', async () => {
  const { shopId, sell } = await shopWithCashier();
  const risky = await addProduct(pool);
  await pool.query(`UPDATE products SET name = '=HYPERLINK("x")', sku = 'قهوة-1' WHERE id = $1`, [risky]);
  await sell('2026-10-10T10:00:00Z', [[risky, 2, '10.00', '12.5000']]);
  const response = await fetch(`http://127.0.0.1:${server.port}/api/sales/reports/export?${new URLSearchParams({ month: '2026-10', shopId })}`, { headers: { authorization: `Bearer ${owner.sub}` } });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/csv; charset=utf-8/);
  assert.equal(response.headers.get('content-disposition'), 'attachment; filename=gross-profit-2026-10.csv');
  const bytes = Buffer.from(await response.arrayBuffer());
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf]);
  const lines = bytes.toString('utf8').split('\r\n');
  assert.equal(lines.length, 3);
  assert.match(lines[1], /^"2026-10","SHOP-[^"]+","قهوة-1","'=HYPERLINK\(""x""\)",2,0,20\.00,0\.00,20\.00,25\.00,-5\.00,-25\.00$/);
});

dbTest('an unknown shop and the warehouse are not found', async () => {
  const [{ id: warehouse }] = (await pool.query("SELECT id FROM branches WHERE location_type = 'WAREHOUSE'")).rows;
  for (const shopId of [randomUUID(), warehouse]) {
    for (const path of ['overview', 'products', 'export']) isError(await call(path, { month: '2026-10', shopId }), 404, 'NOT_FOUND');
    isError(await call('trends', { endMonth: '2026-10', shopId }), 404, 'NOT_FOUND');
  }
});

dbTest('bad filters are refused', async () => {
  for (const path of ['overview', 'products', 'export']) {
    for (const query of ['', 'month=2026-13', 'month=2026-1', 'month=1999-01', 'month=2026-10&month=2026-11', 'month=2026-10&shopId=x']) {
      isError(await server.call(owner, 'GET', `/api/sales/reports/${path}?${query}`), 400, 'VALIDATION_ERROR');
    }
  }
  for (const query of ['', 'endMonth=x', 'endMonth=2026-10&count=0', 'endMonth=2026-10&count=25', 'endMonth=2026-10&count=-1']) {
    isError(await server.call(owner, 'GET', `/api/sales/reports/trends?${query}`), 400, 'VALIDATION_ERROR');
  }
  isError(await call('nothing'), 404, 'NOT_FOUND');
});

dbTest('reports agree with sales history', async () => {
  const { shopId, sell, overview } = await shopWithCashier();
  await sell('2026-10-10T10:00:00Z', [[milk, 2, '42.50'], [tea, 1, '63.10']]);
  await sell('2026-10-11T10:00:00Z', [[tea, 4, '60.05']]);
  const { body: list } = await server.call(owner, 'GET', `/api/sales?${new URLSearchParams({ shopId, from: '2026-09-30T21:00:00Z', to: '2026-10-31T22:00:00Z' })}`);
  const { summary } = await overview('2026-10');
  assert.deepEqual([list.summary.amount, list.summary.units], [summary.sales, summary.unitsSold]);
});

test('an empty report has no margin', () => {
  const empty = toSummary();
  assert.deepEqual([empty.netSales, empty.grossProfit, empty.margin], ['0.00', '0.00', null]);
  assert.equal(toCsv('2026-10', 'All shops', []).split('\r\n').length, 2);
  assert.throws(() => parseMonthQuery({}), { code: 'VALIDATION_ERROR' });
  assert.equal(parseTrendsQuery({ endMonth: '2026-10' }).count, 6);
});
