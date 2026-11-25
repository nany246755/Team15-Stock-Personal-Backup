import "dotenv/config";
import pg from "pg";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL is missing. Check your local .env file."
  );
}

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL.trim(),
  max: 5,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,
});

pool.on("error", (error) => {
  console.error(
    "Unexpected PostgreSQL idle connection error:",
    error.message
  );
});

export async function query(sql, params = []) {
  return pool.query(sql, params);
}
