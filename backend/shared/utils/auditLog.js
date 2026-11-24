// Call inside the same transaction as the change it describes.
export async function writeAudit(client, { actorId, shopId, operation, entityType, entityId, metadata = {} }) {
  await client.query(
    `INSERT INTO audit_log (actor_id, branch_id, operation, entity_type, entity_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [actorId, shopId, operation, entityType, entityId, metadata],
  );
}
