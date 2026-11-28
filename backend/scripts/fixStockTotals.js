// One-time repair of the shared stock numbers, so transfers and sales can work.
//
//   npm --prefix backend run fix-stock            shows what it would change, changes nothing
//   npm --prefix backend run fix-stock -- --apply  makes the changes, all or nothing
//
// The rules it restores (the same ones Sales and Inventory rely on):
// 1. "reserved" at a location equals what live holds (stock_reservations ACTIVE) keep aside there.
// 2. Every product has one company row in stock_balances.
// 3. The company row equals the sum of all locations (on hand and reserved).
// It never changes how many units are on hand at a location, and never deletes anything.
import { pathToFileURL } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config({ path: new URL('../.env', import.meta.url), quiet: true });

const LIVE_RESERVED = `
  SELECT r.branch_id, i.product_id, SUM(i.quantity)::int AS quantity
    FROM stock_reservations r JOIN reservation_items i ON i.reservation_id = r.id
   WHERE r.status = 'ACTIVE' GROUP BY r.branch_id, i.product_id`;

export async function planStockFix(client) {
  const { rows: reserved } = await client.query(
    `SELECT b.code, p.sku, p.name, s.branch_id AS "branchId", s.product_id AS "productId",
            s.reserved AS "from", COALESCE(l.quantity, 0) AS "to"
       FROM branch_stock_balances s
       JOIN branches b ON b.id = s.branch_id JOIN products p ON p.id = s.product_id
       LEFT JOIN (${LIVE_RESERVED}) l ON l.branch_id = s.branch_id AND l.product_id = s.product_id
      WHERE s.reserved <> COALESCE(l.quantity, 0)
      ORDER BY b.code, p.name`,
  );
  // Company totals as they will be after the reserved fix.
  const { rows: totals } = await client.query(
    `WITH fixed AS (
       SELECT s.product_id, s.on_hand, COALESCE(l.quantity, 0) AS reserved
         FROM branch_stock_balances s
         LEFT JOIN (${LIVE_RESERVED}) l ON l.branch_id = s.branch_id AND l.product_id = s.product_id
     ), sums AS (
       SELECT product_id, SUM(on_hand)::int AS on_hand, SUM(reserved)::int AS reserved FROM fixed GROUP BY product_id
     )
     SELECT p.id AS "productId", p.sku, p.name, (g.product_id IS NULL) AS missing,
            g.on_hand AS "onHandFrom", COALESCE(x.on_hand, 0) AS "onHandTo",
            g.reserved AS "reservedFrom", COALESCE(x.reserved, 0) AS "reservedTo"
       FROM products p
       LEFT JOIN stock_balances g ON g.product_id = p.id
       LEFT JOIN sums x ON x.product_id = p.id
      WHERE g.product_id IS NULL
         OR g.on_hand <> COALESCE(x.on_hand, 0) OR g.reserved <> COALESCE(x.reserved, 0)
      ORDER BY p.name`,
  );
  return { reserved, totals };
}

async function applyStockFix(client, { reserved, totals }) {
  for (const row of reserved) {
    await client.query('UPDATE branch_stock_balances SET reserved = $3, version = version + 1 WHERE branch_id = $1 AND product_id = $2',
      [row.branchId, row.productId, row.to]);
  }
  for (const row of totals) {
    // New company rows start with cost 0; the real cost comes from purchase orders (Inventory).
    await client.query(
      `INSERT INTO stock_balances (product_id, on_hand, reserved) VALUES ($1, $2, $3)
       ON CONFLICT (product_id) DO UPDATE SET on_hand = EXCLUDED.on_hand, reserved = EXCLUDED.reserved, version = stock_balances.version + 1`,
      [row.productId, row.onHandTo, row.reservedTo],
    );
  }
}

export async function fixStock({ databaseUrl, apply, log = console.log }) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query('BEGIN');
    // Nobody may change stock while this runs.
    await client.query('LOCK TABLE stock_balances, branch_stock_balances IN SHARE ROW EXCLUSIVE MODE');
    const plan = await planStockFix(client);
    for (const row of plan.reserved) log(`reserved   ${row.code.padEnd(18)} ${row.name.padEnd(24)} ${row.from} -> ${row.to}`);
    for (const row of plan.totals) {
      log(row.missing
        ? `add total  ${row.name.padEnd(43)} on hand ${row.onHandTo}, reserved ${row.reservedTo}`
        : `fix total  ${row.name.padEnd(43)} on hand ${row.onHandFrom} -> ${row.onHandTo}, reserved ${row.reservedFrom} -> ${row.reservedTo}`);
    }
    const changes = plan.reserved.length + plan.totals.length;
    if (apply && changes) await applyStockFix(client, plan);
    await client.query(apply ? 'COMMIT' : 'ROLLBACK');
    log(changes === 0 ? '\nNothing to fix.' : apply ? `\nDone: ${changes} fix(es) made.` : `\nPreview only. Run again with -- --apply to make these ${changes} fix(es).`);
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
    if (!process.env.DATABASE_URL) throw new Error('Add DATABASE_URL to backend/.env.');
    await fixStock({ databaseUrl: process.env.DATABASE_URL, apply: process.argv.includes('--apply') });
  } catch (error) {
    console.error(`\n${error.message}`);
    process.exitCode = 1;
  }
}
