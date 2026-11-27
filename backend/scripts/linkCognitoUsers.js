// Links the people in YOUR local Floci user pool to the shared Neon database, so the backend
// knows their role (app_users) and, for cashiers, their shop (employee_shop_assignments).
//
//   npm --prefix backend run link-users            shows what it would change, changes nothing
//   npm --prefix backend run link-users -- --apply  makes the changes, all or nothing
//
// Each teammate runs it for their own Floci: every laptop has its own pool, so its own Cognito IDs.
// It only adds or updates rows for the users in your pool. It never deletes anything.
import { pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config({ path: new URL('../.env', import.meta.url), quiet: true });

const ROLES = ['OWNER', 'PRODUCT_MANAGER', 'CASHIER'];
const DEFAULT_SHOP = 'MAIN';

export function readSettings(env = process.env) {
  const { DATABASE_URL, COGNITO_USER_POOL_ID, COGNITO_ENDPOINT } = env;
  const missing = Object.entries({ DATABASE_URL, COGNITO_USER_POOL_ID, COGNITO_ENDPOINT }).filter(([, value]) => !value).map(([name]) => name);
  if (missing.length) throw new Error(`Add ${missing.join(', ')} to backend/.env (see backend/.env.example).`);
  // Only a Floci on this computer: real AWS users are added by the Owner, not by this script.
  if (!['localhost', '127.0.0.1'].includes(new URL(COGNITO_ENDPOINT).hostname)) {
    throw new Error('COGNITO_ENDPOINT must be your local Floci, for example http://localhost:4566.');
  }
  return { databaseUrl: DATABASE_URL, poolId: COGNITO_USER_POOL_ID, endpoint: COGNITO_ENDPOINT };
}

async function cognito(endpoint, action, body) {
  const response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': `AWSCognitoIdentityProviderService.${action}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  }).catch(() => { throw new Error(`Floci cannot be reached at ${endpoint}. Is it running?`); });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Floci ${action} failed: ${data.message ?? data.__type ?? response.status}`);
  return data;
}

// Everyone in the pool, with the one role group they belong to.
export async function readFlociUsers({ endpoint, poolId }) {
  const users = [];
  let token;
  do {
    const page = await cognito(endpoint, 'ListUsers', { UserPoolId: poolId, ...(token && { PaginationToken: token }) });
    for (const user of page.Users ?? []) {
      const attributes = Object.fromEntries((user.Attributes ?? []).map(({ Name, Value }) => [Name, Value]));
      const { Groups = [] } = await cognito(endpoint, 'AdminListGroupsForUser', { UserPoolId: poolId, Username: user.Username });
      const roles = Groups.map(({ GroupName }) => GroupName).filter((name) => ROLES.includes(name));
      users.push({
        sub: attributes.sub ?? user.Username,
        email: attributes.email ?? user.Username,
        name: attributes.name || (attributes.email ?? user.Username).split('@')[0],
        role: roles.length === 1 ? roles[0] : null,
        roleProblem: roles.length === 0 ? 'in no role group' : roles.length > 1 ? `in ${roles.length} role groups` : null,
      });
    }
    token = page.PaginationToken;
  } while (token);
  return users;
}

// What has to change for each user. Pure, so it is easy to test.
export function planChanges(users, existing, assignments) {
  return users.map((user) => {
    if (!user.role) return { user, steps: [], skipped: `${user.roleProblem}: add them to exactly one group` };
    const row = existing.get(user.sub);
    const steps = [];
    if (!row) steps.push('add to app_users');
    else {
      if (row.role !== user.role) steps.push(`change role ${row.role} -> ${user.role}`);
      if (row.display_name !== user.name) steps.push(`rename "${row.display_name}" -> "${user.name}"`);
      if (!row.is_active) steps.push('reactivate');
    }
    const shop = row && assignments.get(row.id);
    if (user.role === 'CASHIER' && !shop) steps.push(`assign to shop ${DEFAULT_SHOP}`);
    if (user.role !== 'CASHIER' && shop) steps.push(`end shop assignment (${shop})`);
    return { user, steps };
  });
}

async function readDatabase(client, subs) {
  const { rows: users } = await client.query(
    'SELECT id, cognito_sub, display_name, role, is_active FROM app_users WHERE cognito_sub = ANY($1)', [subs],
  );
  const { rows: shops } = await client.query(
    `SELECT a.user_id, b.code FROM employee_shop_assignments a JOIN branches b ON b.id = a.shop_id
      WHERE a.ended_at IS NULL AND a.user_id = ANY($1)`, [users.map(({ id }) => id)],
  );
  return { existing: new Map(users.map((row) => [row.cognito_sub, row])), assignments: new Map(shops.map((row) => [row.user_id, row.code])) };
}

async function applyChanges(client, plan) {
  const { rows: [shop] } = await client.query(
    "SELECT id FROM branches WHERE code = $1 AND location_type = 'SHOP' AND active", [DEFAULT_SHOP],
  );
  for (const { user, steps } of plan) {
    if (!steps.length) continue;
    const { rows: [row] } = await client.query(
      `INSERT INTO app_users (cognito_sub, display_name, role, is_active) VALUES ($1, $2, $3, TRUE)
       ON CONFLICT (cognito_sub) DO UPDATE SET display_name = EXCLUDED.display_name, role = EXCLUDED.role, is_active = TRUE
       RETURNING id`,
      [user.sub, user.name, user.role],
    );
    if (user.role === 'CASHIER') {
      if (!shop) throw new Error(`There is no active shop with code ${DEFAULT_SHOP}.`);
      await client.query(
        `INSERT INTO employee_shop_assignments (user_id, shop_id, reason)
         SELECT $1, $2, 'Linked from local Floci' WHERE NOT EXISTS
           (SELECT 1 FROM employee_shop_assignments WHERE user_id = $1 AND ended_at IS NULL)`,
        [row.id, shop.id],
      );
    } else {
      await client.query(
        "UPDATE employee_shop_assignments SET ended_at = GREATEST(NOW(), assigned_at + INTERVAL '1 second') WHERE user_id = $1 AND ended_at IS NULL",
        [row.id],
      );
    }
  }
}

export async function linkUsers({ settings, apply, log = console.log }) {
  const users = await readFlociUsers(settings);
  if (!users.length) {
    log('Your Floci pool has no users. Add them first with infrastructure\\cognito\\add-user.ps1.');
    return [];
  }
  const client = new pg.Client({ connectionString: settings.databaseUrl });
  await client.connect();
  try {
    await client.query('BEGIN');
    const { existing, assignments } = await readDatabase(client, users.map(({ sub }) => sub));
    const plan = planChanges(users, existing, assignments);
    for (const { user, steps, skipped } of plan) {
      const what = skipped ? `SKIPPED, ${skipped}` : steps.length ? steps.join(', ') : 'already linked';
      log(`${user.email.padEnd(32)} ${(user.role ?? '-').padEnd(16)} ${what}`);
    }
    const changes = plan.filter(({ steps }) => steps.length).length;
    if (apply && changes) await applyChanges(client, plan);
    await client.query(apply ? 'COMMIT' : 'ROLLBACK');
    log(changes === 0 ? '\nNothing to change.' : apply ? `\nDone: ${changes} user(s) linked.` : `\nPreview only. Run again with -- --apply to make these ${changes} change(s).`);
    return plan;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    await linkUsers({ settings: readSettings(), apply: process.argv.includes('--apply') });
  } catch (error) {
    console.error(`\n${error.message}`);
    process.exitCode = 1;
  }
}
