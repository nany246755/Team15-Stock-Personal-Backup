
import "dotenv/config";
import pg from "pg";

const url = process.env.DATABASE_URL;

if (!url) {
  console.error("DATABASE_URL is missing from .env");
  process.exit(1);
}

const pool = new pg.Pool({
  connectionString: url,
});

try {
  const connection = new URL(url);

  // Safe to display: no password or full URL.
  console.log("Database host:", connection.hostname);
  console.log("Database:", connection.pathname.slice(1));

  const result = await pool.query(`
    SELECT
      current_database() AS database_name,
      current_user AS database_user,
      (
        SELECT COUNT(*)
        FROM products
        WHERE sku = 'HOU-006'
      ) AS product_count,
      (
        SELECT COUNT(*)
        FROM products p
        JOIN branch_stock_balances bs
          ON bs.product_id = p.id
        JOIN branches b
          ON b.id = bs.branch_id
        WHERE p.sku = 'HOU-006'
          AND b.code = 'CENTRAL_WAREHOUSE'
      ) AS warehouse_stock_count,
      (
        SELECT COALESCE(SUM(si.quantity), 0)
        FROM products p
        JOIN sale_items si
          ON si.product_id = p.id
        JOIN sales sa
          ON sa.id = si.sale_id
        WHERE p.sku = 'HOU-006'
          AND sa.status = 'COMPLETED'
          AND sa.completed_at >= NOW() - INTERVAL '30 days'
          AND sa.completed_at <= NOW()
      ) AS units_sold_30_days
  `);

  console.table(result.rows);
} catch (error) {
  console.error("Database check failed:", error.message);
} finally {
  await pool.end();
}
