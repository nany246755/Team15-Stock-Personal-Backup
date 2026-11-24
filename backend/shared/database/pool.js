import pg from 'pg';

export function createPool(connectionString) {
  if (!connectionString) throw new Error('DATABASE_URL is missing.');
  const pool = new pg.Pool({
    connectionString,
    max: 5,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  // A dropped idle connection must not stop the whole process.
  pool.on('error', (error) => console.error(JSON.stringify({ message: 'Idle database connection failed', code: error.code })));
  return pool;
}
