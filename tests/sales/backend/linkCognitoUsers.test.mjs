import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { linkUsers, readSettings } from '../../../backend/scripts/linkCognitoUsers.js';
import { openTestDatabase } from './support/testDatabase.mjs';

const pool = await openTestDatabase();
const skip = pool ? false : 'Start the test database: npm --prefix backend run testdb:start';
const dbTest = (name, run) => test(name, { skip }, run);
const DATABASE = 'postgres://postgres:test@127.0.0.1:55432/team15_test';

// A pretend Floci pool. Change `people` to change what it answers.
let people = [];
let floci;
let settings;
before(async () => {
  floci = createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; }).on('end', () => {
      const action = req.headers['x-amz-target'].split('.').pop();
      const input = JSON.parse(body);
      const answer = action === 'ListUsers'
        ? { Users: people.map(({ sub, email, name }) => ({ Username: sub, Attributes: [{ Name: 'sub', Value: sub }, { Name: 'email', Value: email }, ...(name ? [{ Name: 'name', Value: name }] : [])] })) }
        : { Groups: (people.find(({ sub }) => sub === input.Username)?.groups ?? []).map((GroupName) => ({ GroupName })) };
      res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(answer));
    });
  });
  await new Promise((resolve) => floci.listen(0, '127.0.0.1', resolve));
  settings = readSettings({ DATABASE_URL: DATABASE, COGNITO_USER_POOL_ID: 'pool-1', COGNITO_ENDPOINT: `http://127.0.0.1:${floci.address().port}` });
});
after(async () => {
  await new Promise((resolve) => floci.close(resolve));
  await pool?.end();
});

const run = (apply) => linkUsers({ settings, apply, log: () => {} });
const users = async () => (await pool.query(
  `SELECT u.cognito_sub AS sub, u.display_name AS name, u.role, u.is_active AS active, b.code AS shop
     FROM app_users u
     LEFT JOIN employee_shop_assignments a ON a.user_id = u.id AND a.ended_at IS NULL
     LEFT JOIN branches b ON b.id = a.shop_id
    WHERE u.cognito_sub LIKE 'sub-%' ORDER BY u.cognito_sub`,
)).rows;

dbTest('the preview changes nothing, and apply links each role (cashiers to MAIN)', async () => {
  people = [
    { sub: 'sub-1', email: 'owner.andro@team15.test', groups: ['OWNER'] },
    { sub: 'sub-2', email: 'pm.andro@team15.test', name: 'Mona', groups: ['PRODUCT_MANAGER'] },
    { sub: 'sub-3', email: 'cashier.andro@team15.test', groups: ['CASHIER'] },
    { sub: 'sub-4', email: 'nobody@team15.test', groups: [] },
    { sub: 'sub-5', email: 'both@team15.test', groups: ['OWNER', 'CASHIER'] },
  ];
  const preview = await run(false);
  assert.deepEqual(preview.map(({ steps }) => steps.length), [1, 1, 2, 0, 0]);
  assert.match(preview[3].skipped, /no role group/);
  assert.match(preview[4].skipped, /2 role groups/);
  assert.deepEqual(await users(), [], 'a preview writes nothing');

  await run(true);
  assert.deepEqual(await users(), [
    { sub: 'sub-1', name: 'owner.andro', role: 'OWNER', active: true, shop: null },
    { sub: 'sub-2', name: 'Mona', role: 'PRODUCT_MANAGER', active: true, shop: null },
    { sub: 'sub-3', name: 'cashier.andro', role: 'CASHIER', active: true, shop: 'MAIN' },
  ]);
});

dbTest('running it again changes nothing', async () => {
  const plan = await run(true);
  assert.ok(plan.every(({ steps }) => steps.length === 0));
  assert.equal((await pool.query("SELECT COUNT(*)::int AS n FROM employee_shop_assignments")).rows[0].n, 1);
});

dbTest('a role change in Floci updates the role and ends an old shop assignment', async () => {
  people = [
    { sub: 'sub-1', email: 'owner.andro@team15.test', groups: ['OWNER'] },
    { sub: 'sub-2', email: 'pm.andro@team15.test', name: 'Mona', groups: ['CASHIER'] },
    { sub: 'sub-3', email: 'cashier.andro@team15.test', groups: ['OWNER'] },
  ];
  await pool.query("UPDATE app_users SET is_active = FALSE WHERE cognito_sub = 'sub-1'");
  await run(true);
  assert.deepEqual((await users()).map(({ sub, role, active, shop }) => [sub, role, active, shop]), [
    ['sub-1', 'OWNER', true, null],
    ['sub-2', 'CASHIER', true, 'MAIN'],
    ['sub-3', 'OWNER', true, null],
  ]);
});

dbTest('a failure part-way changes nothing at all', async () => {
  people = [{ sub: 'sub-9', email: 'late.cashier@team15.test', groups: ['CASHIER'] }];
  await pool.query("UPDATE branches SET active = FALSE WHERE code = 'MAIN'");
  await assert.rejects(run(true), /no active shop with code MAIN/);
  assert.equal((await users()).some(({ sub }) => sub === 'sub-9'), false);
  await pool.query("UPDATE branches SET active = TRUE WHERE code = 'MAIN'");
});

test('it only runs against a Floci on this computer, with every setting present', () => {
  assert.throws(() => readSettings({ DATABASE_URL: 'x', COGNITO_USER_POOL_ID: 'p' }), /COGNITO_ENDPOINT/);
  assert.throws(() => readSettings({ DATABASE_URL: 'x', COGNITO_USER_POOL_ID: 'p', COGNITO_ENDPOINT: 'https://cognito-idp.us-east-1.amazonaws.com' }), /local Floci/);
});
