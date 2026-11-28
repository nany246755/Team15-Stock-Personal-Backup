// Zeinab's stock transfer with the team's shared sign-in check, on the LOCAL test database only.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { addProduct, addUser, inconsistencies, openTestDatabase, startServer } from './support/testDatabase.mjs';

const POOL = 'us-east-1_inventory';
const CLIENT = 'web-client';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });

// A pretend Floci that serves its public key, so real signed tokens can be checked.
const floci = createServer((req, res) => {
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: POOL, alg: 'RS256', use: 'sig' };
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ keys: [jwk] }));
});
await new Promise((resolve) => floci.listen(0, '127.0.0.1', resolve));
const endpoint = `http://127.0.0.1:${floci.address().port}`;

// Set before the Inventory code loads, so it uses the local test database and the pretend Floci.
Object.assign(process.env, {
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://postgres:test@127.0.0.1:55432/team15_test',
  COGNITO_USER_POOL_ID: POOL, COGNITO_CLIENT_ID: CLIENT, COGNITO_ENDPOINT: endpoint,
});
const pool = await openTestDatabase();
const skip = pool ? false : 'Start the test database: npm --prefix backend run testdb:start';
const dbTest = (name, run) => test(name, { skip }, run);

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
function tokenFor(sub) {
  const now = Math.floor(Date.now() / 1000);
  const head = `${encode({ alg: 'RS256', typ: 'JWT', kid: POOL })}.${encode({ sub, iss: `${endpoint}/${POOL}`, token_use: 'access', client_id: CLIENT, iat: now, exp: now + 3600 })}`;
  return `${head}.${sign('RSA-SHA256', Buffer.from(head), privateKey).toString('base64url')}`;
}

let server; let owner; let cashier; let warehouse; let main; let shampoo;
before(async () => {
  if (!pool) return;
  const { default: app } = await import('../../../backend/lambdas/inventory/app.js');
  server = await startServer(app);
  owner = await addUser(pool, 'OWNER');
  ({ rows: [{ id: warehouse }] } = await pool.query("SELECT id FROM branches WHERE code = 'CENTRAL_WAREHOUSE'"));
  ({ rows: [{ id: main }] } = await pool.query("SELECT id FROM branches WHERE code = 'MAIN'"));
  cashier = await addUser(pool, 'CASHIER', main);
  shampoo = await addProduct(pool, warehouse, 100);
});
after(async () => {
  await server?.close();
  await pool?.end();
  await new Promise((resolve) => floci.close(resolve));
});

const call = (user, method, path, body) => fetch(`http://127.0.0.1:${server.port}/api/inventory${path}`, {
  method,
  headers: { ...(user && { authorization: `Bearer ${tokenFor(user.sub)}` }), ...(body && { 'content-type': 'application/json' }) },
  body: body && JSON.stringify(body),
}).then(async (response) => ({ status: response.status, body: await response.json() }));
const stock = async (branchId) => (await pool.query('SELECT on_hand FROM branch_stock_balances WHERE branch_id = $1 AND product_id = $2', [branchId, shampoo])).rows[0]?.on_hand ?? 0;
const company = async () => (await pool.query('SELECT on_hand FROM stock_balances WHERE product_id = $1', [shampoo])).rows[0].on_hand;
const newTransfer = (user) => call(user, 'POST', '/stock-transfers', {
  requestId: randomUUID(), transferKind: 'REPLENISHMENT', fromCode: 'CENTRAL_WAREHOUSE', toCode: 'MAIN', items: [{ productId: shampoo, quantity: 20 }],
});

dbTest('reading still works without signing in, but transfer actions need a signed-in Owner', async () => {
  assert.equal((await call(null, 'GET', '/stock-transfers')).status, 200);
  assert.equal((await newTransfer(null)).status, 401);
  assert.equal((await newTransfer(cashier)).status, 403);
  assert.equal((await newTransfer(await addUser(pool, 'PRODUCT_MANAGER'))).status, 403);
  const stranger = { sub: randomUUID() }; // a real token, but no row in app_users
  assert.equal((await newTransfer(stranger)).status, 403);
  const forged = await fetch(`http://127.0.0.1:${server.port}/api/inventory/stock-transfers`, { headers: { authorization: 'Bearer abc.def.ghi' } });
  assert.equal(forged.status, 401);
});

dbTest('the Owner moves 20 units from the warehouse to MAIN, step by step, and both stock tables agree', async () => {
  const created = await newTransfer(owner);
  assert.equal(created.status, 201, JSON.stringify(created.body));
  assert.equal(created.body.status, 'DRAFT');
  const { id } = created.body;

  assert.equal((await call(owner, 'PATCH', `/stock-transfers/${id}/review`, { action: 'approve' })).body.status, 'APPROVED');
  assert.equal((await call(owner, 'POST', `/stock-transfers/${id}/dispatch`)).body.status, 'DISPATCHED');
  assert.deepEqual([await stock(warehouse), await stock(main), await company()], [80, 0, 80], 'on the way: out of the warehouse, not yet in the shop');

  const received = await call(owner, 'POST', `/stock-transfers/${id}/receive`, { items: [{ productId: shampoo, totalReceivedQty: 20, totalLostQty: 0 }] });
  assert.equal(received.body.status, 'RECEIVED', JSON.stringify(received.body));
  assert.equal((await call(owner, 'POST', `/stock-transfers/${id}/complete`)).body.status, 'COMPLETED');
  assert.deepEqual([await stock(warehouse), await stock(main), await company()], [80, 20, 100]);
  assert.deepEqual(await inconsistencies(pool), []);

  const { rows } = await pool.query('SELECT approved_by FROM stock_transfers WHERE id = $1', [id]);
  assert.equal(rows[0].approved_by, owner.id, 'the approval records which Owner did it');
});
