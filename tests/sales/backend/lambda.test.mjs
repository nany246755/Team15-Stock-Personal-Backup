import test from 'node:test';
import assert from 'node:assert/strict';
import serverless from '../../../backend/node_modules/serverless-http/serverless-http.js';
import { createSalesApp } from '../../../backend/lambdas/sales/handler/app.js';
import { withTransaction } from '../../../backend/shared/database/transaction.js';

const event = (headers = {}) => ({
  version: '2.0',
  rawPath: '/api/sales/reservations',
  rawQueryString: '',
  headers: { 'content-type': 'application/json', ...headers },
  requestContext: { http: { method: 'POST', path: '/api/sales/reservations', sourceIp: '127.0.0.1' } },
  body: '{"requestId":"x"}',
  isBase64Encoded: false,
});
const user = { id: 'u', display_name: 'A', role: 'CASHIER', shop_id: 's', permissions: ['SALE_CHECKOUT'] };
const handler = serverless(createSalesApp({
  pool: { query: async () => ({ rows: [user] }) },
  verifyToken: async (token) => ({ sub: token }),
}), { request(request, _event, context) { request.awsRequestId = context.awsRequestId; } });

test('an API Gateway event reaches Express and gets a JSON answer', async () => {
  const signedOut = await handler(event(), { awsRequestId: 'aws-1' });
  assert.equal(signedOut.statusCode, 401);
  assert.deepEqual(JSON.parse(signedOut.body).error, { code: 'UNAUTHENTICATED', message: 'Sign in to continue.', requestId: 'aws-1' });
  const invalid = await handler(event({ authorization: 'Bearer t' }), { awsRequestId: 'aws-2' });
  assert.equal(invalid.statusCode, 400);
  assert.equal(JSON.parse(invalid.body).error.code, 'VALIDATION_ERROR');
});

function fakePool({ failCommit = 0 } = {}) {
  const log = [];
  let failures = failCommit;
  return {
    log,
    connect: async () => ({
      query: async (sql) => {
        log.push(sql.split(' ')[0]);
        if (sql === 'COMMIT' && failures > 0) {
          failures -= 1;
          throw Object.assign(new Error('deadlock'), { code: '40P01' });
        }
      },
      release: () => log.push('release'),
    }),
  };
}

test('a transaction commits, or rolls back and always gives its connection back', async () => {
  const good = fakePool();
  assert.equal(await withTransaction(good, async () => 'done'), 'done');
  assert.deepEqual(good.log, ['BEGIN', 'SET', 'COMMIT', 'release']);
  const bad = fakePool();
  await assert.rejects(withTransaction(bad, async () => { throw new Error('no'); }), /no/);
  assert.deepEqual(bad.log, ['BEGIN', 'SET', 'ROLLBACK', 'release']);
});

test('a deadlock is tried again, but not forever', async () => {
  assert.equal(await withTransaction(fakePool({ failCommit: 2 }), async () => 'done'), 'done');
  await assert.rejects(withTransaction(fakePool({ failCommit: 3 }), async () => 'done'), { code: '40P01' });
});
