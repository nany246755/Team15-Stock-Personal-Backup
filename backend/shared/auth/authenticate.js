import { AppError } from '../errors/AppError.js';

// Cognito proves who the person is. The role, permissions and current shop always come from our database.
const FIND_USER = `
  SELECT u.id, u.display_name, u.role, b.id AS shop_id,
         ARRAY(SELECT permission FROM role_permissions WHERE role = u.role) AS permissions
    FROM app_users u
    LEFT JOIN employee_shop_assignments a
      ON a.user_id = u.id AND a.ended_at IS NULL AND u.role = 'CASHIER'
    LEFT JOIN branches b
      ON b.id = a.shop_id AND b.active AND b.location_type = 'SHOP'
   WHERE u.cognito_sub = $1 AND u.is_active`;

async function readToken(header, verifyToken) {
  const token = /^Bearer (\S+)$/i.exec(header ?? '')?.[1];
  if (!token) return null;
  try {
    return await verifyToken(token);
  } catch {
    return null;
  }
}

export function createAuthenticate({ verifyToken, pool }) {
  return async function authenticate(req, res, next) {
    const claims = await readToken(req.get('authorization'), verifyToken);
    if (!claims?.sub) throw new AppError(401, 'UNAUTHENTICATED', 'Sign in to continue.');

    const { rows: [row] } = await pool.query(FIND_USER, [claims.sub]);
    if (!row) throw new AppError(403, 'FORBIDDEN', 'This account has no access.');
    req.user = { id: row.id, name: row.display_name, role: row.role, shopId: row.shop_id, permissions: row.permissions };
    next();
  };
}

export const requirePermission = (permission) => (req, res, next) => {
  const { permissions } = req.user;
  if (!permissions.includes('*') && !permissions.includes(permission)) {
    throw new AppError(403, 'FORBIDDEN', 'You are not allowed to do this.');
  }
  next();
};

// The shop a cashier is assigned to now. It is never taken from the request.
export function requireShop(user) {
  if (user.role !== 'CASHIER') throw new AppError(403, 'FORBIDDEN', 'Only a cashier can do this.');
  if (!user.shopId) throw new AppError(403, 'NO_ACTIVE_SHOP', 'You are not assigned to an open shop. Ask the Owner.');
  return user.shopId;
}

// The Owner may see every shop, or choose one. A cashier sees only the current shop, whatever the request says.
export const shopFor = (user, wanted) => (user.role === 'OWNER' ? wanted : requireShop(user));

export function requireOwner(req, res, next) {
  if (req.user.role !== 'OWNER') throw new AppError(403, 'FORBIDDEN', 'Only the Owner can do this.');
  next();
}
