import { pool } from "../database/database.js";

// One consistent, read-only PostgreSQL snapshot *per Lambda response*.
// Across independently deployed Lambdas, dashboard refreshes are eventually
// consistent; inventory and sales transactions themselves remain atomic.
export async function respondDashboardRead(res, work) {
  let client;
  let transactionOpen = false;
  try {
    client = await pool.connect();
    await client.query("BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
    transactionOpen = true;
    const data = await work(client.query.bind(client));
    await client.query("COMMIT");
    transactionOpen = false;
    if (data?.notFound) return res.status(404).json({ code: "LOCATION_NOT_FOUND", message: "Selected location does not exist or is inactive." });
    return res.json(data);
  } catch (error) {
    if (transactionOpen) {
      try { await client.query("ROLLBACK"); } catch (rollbackError) {
        console.error("Dashboard rollback failed:", rollbackError);
      }
    }
    console.error("Dashboard read failed:", error);
    return res.status(503).json({ code: "DASHBOARD_UNAVAILABLE", message: "Dashboard data is temporarily unavailable." });
  } finally {
    client?.release();
  }
}
