// A throwaway PostgreSQL on this computer. Start it with: npm --prefix backend run testdb:start
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createPool } from '../../../../backend/shared/database/pool.js';

const url = process.env.TEST_DATABASE_URL ?? 'postgres://postgres:test@127.0.0.1:55432/team15_test';

// These tests erase the database, so they refuse to run anywhere else, such as Neon.
const { hostname, pathname } = new URL(url);
if (!['127.0.0.1', 'localhost'].includes(hostname) || pathname !== '/team15_test') {
  throw new Error('Tests only run on the local team15_test database.');
}

export async function openTestDatabase() {
  const pool = createPool(url);
  try {
    await pool.query('SELECT 1');
  } catch {
    await pool.end();
    return null;
  }
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  for (const file of ['001_initial_schema', '002_multi_branch_workflows', '003_warehouse_and_final_decisions']) {
    await pool.query(await readFile(new URL(`../../../../database/migrations/${file}.sql`, import.meta.url), 'utf8'));
  }
  return pool;
}

const one = async (pool, sql, values) => (await pool.query(sql, values)).rows[0];

export async function addShop(pool) {
  return (await one(pool, 'INSERT INTO branches (code, name) VALUES ($1, $1) RETURNING id', [`SHOP-${randomUUID()}`])).id;
}

export async function addUser(pool, role, shopId) {
  const { id, cognito_sub: sub } = await one(
    pool, 'INSERT INTO app_users (cognito_sub, display_name, role) VALUES ($1, $2, $3) RETURNING id, cognito_sub', [randomUUID(), `Test ${role}`, role],
  );
  if (shopId) await pool.query('INSERT INTO employee_shop_assignments (user_id, shop_id) VALUES ($1, $2)', [id, shopId]);
  return { id, sub };
}

export async function addProduct(pool, shopId, onHand, { active = true, price = '10.00', cost = '6.0000' } = {}) {
  const name = `Product ${randomUUID()}`;
  await pool.query("INSERT INTO product_categories (name) VALUES ('Test') ON CONFLICT DO NOTHING");
  const { id } = await one(
    pool, "INSERT INTO products (sku, name, category, selling_price, active) VALUES ($1, $1, 'Test', $3, $2) RETURNING id", [name, active, price],
  );
  await pool.query('INSERT INTO stock_balances (product_id, on_hand, moving_average_cost) VALUES ($1, 0, $2)', [id, cost]);
  if (shopId) await addStock(pool, shopId, id, onHand);
  return id;
}

export async function addStock(pool, shopId, productId, onHand) {
  await pool.query('UPDATE stock_balances SET on_hand = on_hand + $2 WHERE product_id = $1', [productId, onHand]);
  await pool.query('INSERT INTO branch_stock_balances (branch_id, product_id, on_hand) VALUES ($1, $2, $3)', [shopId, productId, onHand]);
}

export async function reserved(pool, shopId, productId) {
  const { reserved: value } = await one(
    pool, 'SELECT reserved FROM branch_stock_balances WHERE branch_id = $1 AND product_id = $2', [shopId, productId],
  );
  return value;
}

export async function shopStock(pool, shopId, productId) {
  const { on_hand: onHand, reserved: held } = await one(
    pool, 'SELECT on_hand, reserved FROM branch_stock_balances WHERE branch_id = $1 AND product_id = $2', [shopId, productId],
  );
  return [onHand, held];
}

// A finished sale, written directly so it can have any date.
export async function addSale(pool, { shopId, cashierId, at, method = 'CASH', reference = null, status: state = 'COMPLETED', items }) {
  const { id } = await one(
    pool,
    `INSERT INTO sales (request_id, cashier_id, branch_id, status, payment_method, payment_status, external_payment_reference, completed_at)
     VALUES (gen_random_uuid()::text, $1, $2, $3, $4, 'CONFIRMED', $5, $6) RETURNING id`,
    [cashierId, shopId, state, method, reference, at],
  );
  const itemIds = [];
  for (const [productId, quantity, price, cost = '7.7777'] of items) {
    itemIds.push((await one(
      pool, 'INSERT INTO sale_items (sale_id, product_id, quantity, unit_sale_price, unit_cost_at_sale) VALUES ($1, $2, $3, $4, $5) RETURNING id', [id, productId, quantity, price, cost],
    )).id);
  }
  return { id, itemIds };
}

export async function addReturn(pool, { saleId, cashierId, ownerId, state, items, processedAt = null }) {
  const { id } = await one(
    pool,
    `INSERT INTO sale_returns (sale_id, request_id, requested_by, approved_by, status, reason, processed_at)
     VALUES ($1, gen_random_uuid()::text, $2, $3, $4, 'Test', $5) RETURNING id`,
    [saleId, cashierId, ownerId, state, processedAt],
  );
  for (const [itemId, quantity, condition = 'RESELLABLE'] of items) {
    await pool.query('INSERT INTO return_items (sale_return_id, sale_item_id, quantity, condition) VALUES ($1, $2, $3, $4)', [id, itemId, quantity, condition]);
  }
}

// Makes a hold look as if it started 20 minutes ago.
export const makeOverdue = (pool, id) => pool.query(
  "UPDATE stock_reservations SET created_at = NOW() - INTERVAL '20 minutes', expires_at = NOW() - INTERVAL '10 minutes' WHERE id = $1", [id],
);

export const status = async (pool, id) => (await one(pool, 'SELECT status FROM stock_reservations WHERE id = $1', [id])).status;

export async function inconsistencies(pool) {
  return (await pool.query('SELECT * FROM v_branch_stock_reconciliation WHERE NOT is_consistent')).rows;
}

// In these tests the token is simply the Cognito subject.
export async function startServer(app) {
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const call = async (user, method, path, body) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method,
      headers: { ...(user && { authorization: `Bearer ${typeof user === 'string' ? user : user.sub}` }), ...(body !== undefined && { 'content-type': 'application/json' }) },
      body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null, headers: response.headers };
  };
  return { call, port: server.address().port, close: () => new Promise((resolve) => { server.close(resolve); server.closeAllConnections(); }) };
}
