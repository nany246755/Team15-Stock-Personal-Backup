const deadlock = new Set(['40P01', '40001']);
const ATTEMPTS = 3;

async function once(pool, work) {
  const client = await pool.connect();
  let broken;
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL lock_timeout = '5s'");
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch((problem) => { broken = problem; });
    throw error;
  } finally {
    client.release(broken);
  }
}

// Everything in "work" is saved together or not at all. It may run again after a deadlock,
// so it must only talk to the database.
export async function withTransaction(pool, work) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await once(pool, work);
    } catch (error) {
      if (attempt === ATTEMPTS || !deadlock.has(error.code)) throw error;
    }
  }
}
