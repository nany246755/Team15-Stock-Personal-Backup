import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { fixStock } from '../../../backend/scripts/fixStockTotals.js';
import { addProduct, addShop, addUser, inconsistencies, openTestDatabase } from './support/testDatabase.mjs';

const DATABASE = 'postgres://postgres:test@127.0.0.1:55432/team15_test';
const pool = await openTestDatabase();
const skip = pool ? false : 'Start the test database: npm --prefix backend run testdb:start';
const dbTest = (name, run) => test(name, { skip }, run);
after(async () => { await pool?.end(); });

const run = (apply) => fixStock({ databaseUrl: DATABASE, apply, log: () => {} });

dbTest('it restores the stock rules, previews first, and never changes units on hand', async () => {
  // Recreate what Neon looks like: a warehouse row with typed-in "reserved" and no company row.
  const { rows: [{ id: warehouse }] } = await pool.query("SELECT id FROM branches WHERE code = 'CENTRAL_WAREHOUSE'");
  const shop = await addShop(pool);
  const shampoo = await addProduct(pool, warehouse, 100);
  const soap = await addProduct(pool, shop, 50);
  await pool.query('UPDATE branch_stock_balances SET reserved = 10 WHERE product_id = $1', [shampoo]);
  await pool.query('DELETE FROM stock_balances WHERE product_id = $1', [shampoo]);
  await pool.query('UPDATE stock_balances SET on_hand = 7 WHERE product_id = $1', [soap]); // wrong company total

  const preview = await run(false);
  assert.equal(preview.reserved.length, 1);
  assert.deepEqual(preview.totals.map(({ missing, onHandTo }) => [missing, onHandTo]).sort(), [[false, 50], [true, 100]]);
  assert.equal((await pool.query('SELECT 1 FROM stock_balances WHERE product_id = $1', [shampoo])).rowCount, 0, 'a preview changes nothing');

  await run(true);
  const { rows: [branch] } = await pool.query('SELECT on_hand, reserved FROM branch_stock_balances WHERE product_id = $1', [shampoo]);
  assert.deepEqual(branch, { on_hand: 100, reserved: 0 }, 'units on hand stay; the typed-in reserved becomes 0');
  const { rows: totals } = await pool.query('SELECT product_id, on_hand, reserved FROM stock_balances WHERE product_id = ANY($1) ORDER BY on_hand', [[shampoo, soap]]);
  assert.deepEqual(totals.map(({ on_hand, reserved }) => [on_hand, reserved]), [[50, 0], [100, 0]]);
  assert.deepEqual(await inconsistencies(pool), []);

  const again = await run(true);
  assert.deepEqual([again.reserved.length, again.totals.length], [0, 0], 'running it again finds nothing');
});

dbTest('a live hold keeps its reserved units, and only the typed-in extra is removed', async () => {
  const shop = await addShop(pool);
  const cashier = await addUser(pool, 'CASHIER', shop);
  const tea = await addProduct(pool, shop, 10);
  const { rows: [hold] } = await pool.query(
    'INSERT INTO stock_reservations (request_id, branch_id, cashier_id) VALUES (gen_random_uuid()::text, $1, $2) RETURNING id', [shop, cashier.id]);
  await pool.query('INSERT INTO reservation_items (reservation_id, product_id, quantity) VALUES ($1, $2, 2)', [hold.id, tea]);
  await pool.query('UPDATE branch_stock_balances SET reserved = 5 WHERE product_id = $1', [tea]); // 2 real + 3 typed in
  await pool.query('UPDATE stock_balances SET reserved = 5 WHERE product_id = $1', [tea]);
  await run(true);
  const { rows: [row] } = await pool.query('SELECT reserved FROM branch_stock_balances WHERE product_id = $1', [tea]);
  assert.equal(row.reserved, 2);
  assert.equal((await pool.query('SELECT reserved FROM stock_balances WHERE product_id = $1', [tea])).rows[0].reserved, 2);
});
