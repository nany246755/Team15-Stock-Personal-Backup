import { pool } from "./database/database.js";

async function checkConnection() {
  try {
    const result = await pool.query(`
      SELECT
        current_database() AS database_name,
        COUNT(*)::integer AS total_tables
      FROM information_schema.tables
      WHERE table_schema = 'public'
        AND table_type = 'BASE TABLE'
    `);

    console.log("Connected to Neon successfully!");
    console.log("Database:", result.rows[0].database_name);
    console.log("Total public tables:", result.rows[0].total_tables);
  } catch (error) {
    console.error("Database connection failed:", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

checkConnection();