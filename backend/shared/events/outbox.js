// Call inside the same transaction as the change. A publisher sends the event after the commit.
export async function addEvent(client, { type, aggregateId, shopId, payload }) {
  await client.query(
    'INSERT INTO outbox_events (event_type, aggregate_id, branch_id, payload) VALUES ($1, $2, $3, $4)',
    [type, aggregateId, shopId, payload],
  );
}
