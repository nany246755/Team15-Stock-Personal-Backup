// Read model for the Owner Approvals Center. All actual decisions continue to
// use the existing repricingService transactional review/apply functions.
const VALID_STATUSES = new Set(["ALL", "SUBMITTED", "APPROVED", "REJECTED", "APPLIED"]);

export function parseOwnerApprovalFilters(query = {}) {
  const status = query.status === undefined ? "SUBMITTED" : query.status;
  const search = query.search === undefined ? "" : query.search;
  const limit = query.limit === undefined ? 50 : Number(query.limit);
  const offset = query.offset === undefined ? 0 : Number(query.offset);
  if (typeof status !== "string" || !VALID_STATUSES.has(status)) {
    throw new RangeError("status must be ALL, SUBMITTED, APPROVED, REJECTED or APPLIED.");
  }
  if (typeof search !== "string" || search.length > 120) {
    throw new RangeError("search must be 120 characters or fewer.");
  }
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 ||
      !Number.isInteger(offset) || offset < 0 || offset > 10000) {
    throw new RangeError("limit must be 1–100 and offset 0–10000.");
  }
  return { status, search: search.trim(), limit, offset };
}

export async function readOwnerApprovals(query, { status, search, limit, offset }) {
  const totals = await query(`/* owner:approvals:totals */
    SELECT COUNT(DISTINCT b.id) FILTER (WHERE b.status = 'SUBMITTED')::int AS pending,
           COUNT(i.id) FILTER (WHERE b.status = 'SUBMITTED')::int AS pending_products,
           COUNT(DISTINCT b.id) FILTER (WHERE b.status = 'APPROVED')::int AS approved,
           COUNT(DISTINCT b.id) FILTER (WHERE b.status = 'REJECTED')::int AS rejected
      FROM public.repricing_batches b
      LEFT JOIN public.repricing_batch_items i ON i.batch_id = b.id`, []);

  const count = await query(`/* owner:approvals:count */
    SELECT COUNT(*)::int AS count
      FROM public.repricing_batches b
      JOIN public.app_users requester ON requester.id = b.requested_by
     WHERE b.status IN ('SUBMITTED', 'APPROVED', 'REJECTED', 'APPLIED')
       AND ($1::text = 'ALL' OR b.status = $1)
       AND ($2::text = '' OR b.reason ILIKE '%' || $2 || '%'
            OR requester.display_name ILIKE '%' || $2 || '%'
            OR b.id::text ILIKE '%' || $2 || '%')`, [status, search]);

  const data = await query(`/* owner:approvals:list */
    SELECT b.id, b.reason, b.status, b.created_at, b.reviewed_at,
           requester.display_name AS requester,
           COUNT(i.id)::int AS item_count
      FROM public.repricing_batches b
      JOIN public.app_users requester ON requester.id = b.requested_by
      LEFT JOIN public.repricing_batch_items i ON i.batch_id = b.id
     WHERE b.status IN ('SUBMITTED', 'APPROVED', 'REJECTED', 'APPLIED')
       AND ($1::text = 'ALL' OR b.status = $1)
       AND ($2::text = '' OR b.reason ILIKE '%' || $2 || '%'
            OR requester.display_name ILIKE '%' || $2 || '%'
            OR b.id::text ILIKE '%' || $2 || '%')
     GROUP BY b.id, requester.display_name
     ORDER BY b.created_at DESC, b.id DESC LIMIT $3 OFFSET $4`,
  [status, search, limit, offset]);

  const first = totals.rows[0] ?? {};
  return {
    source: "neon", count: Number(count.rows[0]?.count ?? 0),
    filters: { status, search, limit, offset },
    summary: {
      pending: Number(first.pending ?? 0), pendingProducts: Number(first.pending_products ?? 0),
      approved: Number(first.approved ?? 0), rejected: Number(first.rejected ?? 0)
    },
    requests: data.rows.map((row) => ({
      id: row.id, title: row.reason, status: row.status,
      requester: row.requester, submittedAt: row.created_at,
      reviewedAt: row.reviewed_at, itemCount: Number(row.item_count ?? 0),
      type: Number(row.item_count) === 1 ? "Individual pricing" : "Bulk repricing"
    }))
  };
}
