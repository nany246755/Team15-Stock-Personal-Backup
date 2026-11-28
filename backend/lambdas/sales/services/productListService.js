import { requireShop } from '../../../shared/auth/authenticate.js';
import { AppError } from '../../../shared/errors/AppError.js';

// Products for Checkout and Product availability, with the stock of the cashier's own shop.
// The shop always comes from the signed-in account, never from the request.
export function createProductListService({ pool, products }) {
  const list = (user, { search, limit }) => products.findProducts(pool, { shopId: requireShop(user), search, limit });

  async function byBarcode(user, barcode) {
    const found = await products.findByBarcode(pool, { shopId: requireShop(user), barcode });
    if (!found) throw new AppError(404, 'NOT_FOUND', `No product has barcode ${barcode}. Search by name instead.`);
    return found;
  }

  return { list, byBarcode };
}
