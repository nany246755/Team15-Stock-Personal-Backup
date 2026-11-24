// Owner user access is recorded in Neon; Cognito is the identity provider.
// This module intentionally does not provision Cognito accounts or send email.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const STAFF_ROLES = new Set(["PRODUCT_MANAGER", "CASHIER"]);
const POLICY = Object.freeze({
  currency: "EGP", timezone: "Africa/Cairo", reservationMinutes: 10,
  returnsLocation: "Original shop only", damagedReturns: "Central warehouse inspection",
  pricingApproval: "Owner approval required"
});

export class OwnerAdminError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const fail = (status, code, message) => { throw new OwnerAdminError(status, code, message); };
const validUuid = (value) => typeof value === "string" && UUID.test(value);
const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

function validateStaffPatch(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    fail(400, "INVALID_BODY", "A JSON object is required.");
  }
  const keys = Object.keys(body);
  if (!keys.length || keys.some((key) => !["role", "is_active", "shop_id"].includes(key))) {
    fail(400, "INVALID_FIELDS", "Only role, is_active and shop_id may be updated.");
  }
  if (has(body, "role") && !STAFF_ROLES.has(body.role)) {
    fail(400, "INVALID_ROLE", "Only Cashier and Product Manager are supported in staff management.");
  }
  if (has(body, "is_active") && typeof body.is_active !== "boolean") {
    fail(400, "INVALID_ACTIVE", "is_active must be true or false.");
  }
  if (has(body, "shop_id") && body.shop_id !== null && !validUuid(body.shop_id)) {
    fail(400, "INVALID_SHOP", "shop_id must be a valid UUID or null.");
  }
  return body;
}

async function inOwnerTransaction(pool, work) {
  const client = await pool.connect();
  let begun = false;
  try {
    await client.query("BEGIN");
    begun = true;
    const value = await work(client.query.bind(client));
    await client.query("COMMIT");
    begun = false;
    return value;
  } catch (error) {
    if (begun) {
      try { await client.query("ROLLBACK"); } catch (rollbackError) {
        console.error("Owner admin rollback failed:", rollbackError);
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

async function checkCurrentOwner(query, actorId) {
  const current = await query(
    `/* owner:actor-lock */ SELECT id FROM public.app_users
      WHERE id = $1 AND role = 'OWNER' AND is_active = TRUE FOR UPDATE`, [actorId]
  );
  if (!current.rows.length) fail(403, "OWNER_REQUIRED", "An active Owner account is required.");
}

async function recordOwnerChange(query, { actorId, operation, targetId, metadata }) {
  await query(
    `/* owner:audit */ INSERT INTO public.audit_log
      (actor_id, operation, entity_type, entity_id, metadata)
      VALUES ($1, $2, 'APP_USER', $3, $4::jsonb)`, [actorId, operation, targetId, JSON.stringify(metadata)]
  );
  await query(
    `/* owner:outbox */ INSERT INTO public.outbox_events
      (event_type, aggregate_id, payload)
      VALUES ($1, $2, $3::jsonb)`, [operation, targetId, JSON.stringify({ user_id: targetId, ...metadata })]
  );
}

function publicUser(row) {
  return {
    id: row.id, name: row.display_name, role: row.role,
    isActive: row.is_active === true, branchId: row.shop_id ?? null,
    branchName: row.shop_name ?? null, createdAt: row.created_at ?? null
  };
}

export async function listOwnerUsers(query) {
  const result = await query(`/* owner:users */
    SELECT u.id, u.display_name, u.role, u.is_active, u.created_at,
           e.shop_id, b.name AS shop_name
      FROM public.app_users u
      LEFT JOIN public.employee_shop_assignments e
        ON e.user_id = u.id AND e.ended_at IS NULL
      LEFT JOIN public.branches b ON b.id = e.shop_id
     ORDER BY u.display_name, u.id`, []);
  return { source: "neon", count: result.rows.length, users: result.rows.map(publicUser) };
}

export async function listOwnerShops(query) {
  const result = await query(`/* owner:shops */
    SELECT id, name FROM public.branches
     WHERE active = TRUE AND location_type = 'SHOP'
     ORDER BY name, id`, []);
  return { source: "neon", shops: result.rows };
}

export async function readOwnerSettings(query) {
  const result = await query(`/* owner:settings */
    SELECT value FROM public.system_settings WHERE key = 'business_name'`, []);
  const raw = result.rows[0]?.value;
  return {
    source: "neon", businessName: typeof raw === "string" && raw.trim() ? raw : "Team15 Stock",
    policies: { ...POLICY }
  };
}

export async function saveOwnerBusinessName(pool, actor, body) {
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some((key) => key !== "name") ||
      typeof body.name !== "string" || body.name.trim().length < 2 || body.name.trim().length > 80) {
    fail(400, "INVALID_BUSINESS_NAME", "Business name must contain 2–80 characters.");
  }
  const name = body.name.trim();
  return inOwnerTransaction(pool, async (query) => {
    await checkCurrentOwner(query, actor.id);
    await query(`/* owner:settings-write */
      INSERT INTO public.system_settings (key, value, updated_by)
      VALUES ('business_name', $1::jsonb, $2)
      ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value,
        updated_by = EXCLUDED.updated_by, updated_at = NOW()`, [JSON.stringify(name), actor.id]);
    await recordOwnerChange(query, {
      actorId: actor.id, operation: "BUSINESS_NAME_UPDATED", targetId: actor.id,
      metadata: { business_name: name }
    });
    return { source: "neon", businessName: name, policies: { ...POLICY } };
  });
}

export async function updateExistingStaff(pool, actor, id, untrustedBody) {
  if (!validUuid(id)) fail(400, "INVALID_USER_ID", "A valid user ID is required.");
  const body = validateStaffPatch(untrustedBody);
  if (id.toLowerCase() === String(actor.id).toLowerCase()) {
    fail(403, "SELF_EDIT_FORBIDDEN", "Owners cannot change their own access here.");
  }

  return inOwnerTransaction(pool, async (query) => {
    await checkCurrentOwner(query, actor.id);
    const found = await query(`/* owner:user-lock */
      SELECT id, display_name, role, is_active, created_at
      FROM public.app_users WHERE id = $1 FOR UPDATE`, [id]);
    const user = found.rows[0];
    if (!user) fail(404, "USER_NOT_FOUND", "This staff account does not exist.");
    if (user.role === "OWNER") fail(403, "OWNER_PROTECTED", "Owner accounts cannot be changed by staff management.");

    const role = has(body, "role") ? body.role : user.role;
    const isActive = has(body, "is_active") ? body.is_active : user.is_active;
    if (role !== "CASHIER" && has(body, "shop_id") && body.shop_id !== null) {
      fail(400, "SHOP_NOT_APPLICABLE", "Only Cashiers can be assigned to a shop.");
    }

    const assignment = await query(`/* owner:assignment-lock */
      SELECT id, shop_id FROM public.employee_shop_assignments
      WHERE user_id = $1 AND ended_at IS NULL FOR UPDATE`, [id]);
    const oldShopId = assignment.rows[0]?.shop_id ?? null;
    const shopId = role === "CASHIER"
      ? (has(body, "shop_id") ? body.shop_id : oldShopId)
      : null;
    if (role === "CASHIER") {
      if (!validUuid(shopId)) fail(422, "SHOP_REQUIRED", "A Cashier must have exactly one active shop.");
      const shop = await query(`/* owner:shop-check */
        SELECT id, name FROM public.branches
        WHERE id = $1 AND active = TRUE AND location_type = 'SHOP' FOR SHARE`, [shopId]);
      if (!shop.rows.length) fail(422, "SHOP_NOT_FOUND", "Choose an active shop, not the warehouse.");
    }

    await query(`/* owner:user-update */
      UPDATE public.app_users SET role = $2, is_active = $3 WHERE id = $1`, [id, role, isActive]);
    if (oldShopId && (role !== "CASHIER" || oldShopId !== shopId)) {
      await query(`/* owner:assignment-end */
        UPDATE public.employee_shop_assignments
        SET ended_at = clock_timestamp(), reason = 'Owner reassignment'
        WHERE user_id = $1 AND ended_at IS NULL`, [id]);
    }
    if (role === "CASHIER" && oldShopId !== shopId) {
      await query(`/* owner:assignment-create */
        INSERT INTO public.employee_shop_assignments
          (user_id, shop_id, assigned_by) VALUES ($1, $2, $3)`, [id, shopId, actor.id]);
    }
    await recordOwnerChange(query, {
      actorId: actor.id, operation: "STAFF_ACCESS_UPDATED", targetId: id,
      metadata: { role, is_active: isActive, shop_id: shopId }
    });
    return {
      id, name: user.display_name, role, isActive: isActive === true,
      branchId: shopId, createdAt: user.created_at ?? null
    };
  });
}
