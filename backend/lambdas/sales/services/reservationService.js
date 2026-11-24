import { AppError } from '../../../shared/errors/AppError.js';
import { requireShop } from '../../../shared/auth/authenticate.js';
import { sameItems } from '../models/reservation.js';

const toResult = ({ id, status, shopId, expiresAt }, items) => ({ id, status, shopId, expiresAt, items });
const negative = (items) => items.map(({ productId, quantity }) => ({ productId, quantity: -quantity }));

export function createReservationService({ transaction, reservations, stock: stockRows }) {
  // The same request sent again returns the first hold. It never reserves twice.
  async function replay(client, user, shopId, { requestId, items }) {
    const first = await reservations.findByRequestId(client, requestId);
    const firstItems = await reservations.sumItems(client, [first.id]);
    if (first.cashierId !== user.id || first.shopId !== shopId || !sameItems(firstItems, items)) {
      throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'This request ID was already used for a different basket.');
    }
    if (!first.isLive) {
      throw new AppError(409, 'RESERVATION_EXPIRED', 'This hold has ended. Take payment again to continue.');
    }
    return { created: false, reservation: toResult(first, firstItems) };
  }

  function checkBasket(items, products, stock) {
    const unknown = items.filter(({ productId }) => !products.get(productId)?.active);
    if (unknown.length > 0) {
      throw new AppError(422, 'PRODUCT_NOT_AVAILABLE', 'A product in the basket is no longer sold. Remove it and try again.', {
        productIds: unknown.map(({ productId }) => productId),
      });
    }
    const short = items
      .map(({ productId, quantity }) => ({ productId, name: products.get(productId).name, requested: quantity, available: stock.get(productId) ?? 0 }))
      .filter(({ requested, available }) => requested > available);
    if (short.length > 0) {
      const [{ name, available }] = short;
      const message = available > 0 ? `Only ${available} of ${name} left in this shop.` : `${name} is out of stock in this shop.`;
      throw new AppError(409, 'INSUFFICIENT_STOCK', message, { items: short });
    }
  }

  async function create(user, input) {
    const shopId = requireShop(user);
    const { requestId, items } = input;
    return transaction(async (client) => {
      const reservation = await reservations.insertReservation(client, { requestId, shopId, cashierId: user.id });
      if (!reservation) return replay(client, user, shopId, input);

      const wanted = items.map(({ productId }) => productId);
      const overdue = await reservations.lockOverdue(client, shopId, wanted);
      const freed = await reservations.sumItems(client, overdue);
      const affected = [...new Set([...wanted, ...freed.map(({ productId }) => productId)])];

      const stock = await stockRows.lockStock(client, shopId, affected);
      const products = await reservations.findProducts(client, wanted);
      for (const { productId, quantity } of freed) stock.set(productId, (stock.get(productId) ?? 0) + quantity);
      checkBasket(items, products, stock);

      await reservations.setStatus(client, overdue, 'EXPIRED');
      await stockRows.changeReserved(client, shopId, negative(freed));
      await reservations.insertItems(client, reservation.id, items);
      await stockRows.changeReserved(client, shopId, items);
      return { created: true, reservation: toResult(reservation, items) };
    });
  }

  // Safe to call again: stock is given back only once.
  async function release(user, id) {
    await transaction(async (client) => {
      const reservation = await reservations.lockById(client, id);
      if (!reservation || reservation.cashierId !== user.id) {
        throw new AppError(404, 'NOT_FOUND', 'This reservation does not exist.');
      }
      if (reservation.status === 'COMMITTED') {
        throw new AppError(409, 'INVALID_STATE', 'This basket was already sold.');
      }
      if (reservation.status !== 'ACTIVE') return;

      const items = await reservations.sumItems(client, [id]);
      await stockRows.lockStock(client, reservation.shopId, items.map(({ productId }) => productId));
      await reservations.setStatus(client, [id], reservation.isLive ? 'RELEASED' : 'EXPIRED');
      await stockRows.changeReserved(client, reservation.shopId, negative(items));
    });
  }

  return { create, release };
}
