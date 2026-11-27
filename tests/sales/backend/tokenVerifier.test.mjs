import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { generateKeyPairSync, sign } from 'node:crypto';
import { createTokenVerifier } from '../../../backend/shared/auth/cognito.js';

// A pretend Floci on this computer: it serves its public key over plain http, like the real one.
const POOL = 'us-east-1_test15';
const CLIENT = 'web-client';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = generateKeyPairSync('rsa', { modulusLength: 2048 });
let server; let endpoint; let keyRequests = 0;

before(async () => {
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: POOL, alg: 'RS256', use: 'sig' };
  server = createServer((req, res) => {
    if (req.url !== `/${POOL}/.well-known/jwks.json`) return res.writeHead(400).end();
    keyRequests += 1;
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ keys: [jwk] }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  endpoint = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((resolve) => server.close(resolve)));

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
function token(changes = {}, key = privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    sub: 'user-1', iss: `${endpoint}/${POOL}`, token_use: 'access', client_id: CLIENT,
    'cognito:groups': ['CASHIER'], iat: now, exp: now + 3600, ...changes,
  };
  const head = `${encode({ alg: 'RS256', typ: 'JWT', kid: POOL })}.${encode(claims)}`;
  return `${head}.${sign('RSA-SHA256', Buffer.from(head), key).toString('base64url')}`;
}
const verifier = () => createTokenVerifier({ userPoolId: POOL, clientId: CLIENT, endpoint: `${endpoint}/` });

test('a Floci access token for our app client is accepted, and the keys are downloaded once', async () => {
  const check = verifier();
  const before = keyRequests;
  assert.equal((await check(token())).sub, 'user-1');
  assert.deepEqual((await check(token({ sub: 'user-2' })))['cognito:groups'], ['CASHIER']);
  assert.equal(keyRequests - before, 1);
});

test('forged, wrong or ended tokens are refused', async () => {
  const check = verifier();
  const real = token();
  const [head, , signature] = real.split('.');
  const asOwner = `${head}.${encode({ ...JSON.parse(Buffer.from(real.split('.')[1], 'base64url')), 'cognito:groups': ['OWNER'] })}.${signature}`;
  const refused = [
    ['a changed group', asOwner],
    ['another key', token({}, other.privateKey)],
    ['another app client', token({ client_id: 'someone-else' })],
    ['an ID token', token({ token_use: 'id' })],
    ['another issuer', token({ iss: 'https://evil.example/pool' })],
    ['an ended token', token({ iat: 1, exp: 2 })],
    ['garbage', 'abc.def.ghi'],
  ];
  for (const [name, value] of refused) await assert.rejects(check(value), undefined, name);
});

test('without COGNITO_ENDPOINT it checks real AWS only, so a Floci token is refused', async () => {
  await assert.rejects(createTokenVerifier({ userPoolId: POOL, clientId: CLIENT })(token()));
});

test('missing settings are reported at start-up', () => {
  assert.throws(() => createTokenVerifier({ userPoolId: '', clientId: CLIENT }), /COGNITO_USER_POOL_ID/);
});
