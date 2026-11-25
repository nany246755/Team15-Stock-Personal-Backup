import { requireShop } from '../../../shared/auth/authenticate.js';
import { AppError } from '../../../shared/errors/AppError.js';
import { addEvent } from '../../../shared/events/outbox.js';
import { writeAudit } from '../../../shared/utils/auditLog.js';
import { toCents } from '../models/checkout.js';
import { toSale, totalOf } from '../models/sale.js';

export function createCheckoutService({ transaction, reservations, stock, sales }) {
  const receipt = async (client, id) =>
    toSale(await sales.findById(client, id, null), await sales.findLines(client, [id]));

  // The same checkout sent again returns the first sale. It never sells twice.
  function checkSameSale(sale, user, input) {
    if (sale.cashierId !== user.id || sale.reservationId !== input.reservationId
      || sale.paymentMethod !== input.paymentMethod || sale.externalPaymentReference !== input.externalPaymentReference) {
      throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'This request ID was already used for a different sale.');
    }
  }

  function checkHold(hold, shopId) {
    if (hold.status === 'COMMITTED') throw new AppError(409, 'INVALID_STATE', 'This basket was already sold.');
    if (hold.shopId !== shopId) throw new AppError(409, 'INVALID_STATE', 'This basket was held in another shop.');
    if (!hold.isLive) throw new AppError(409, 'RESERVATION_EXPIRED', 'The 10-minute hold ended. Take payment again to continue.');
  }

  function checkLines(items, lines, shown) {
    const archived = items.filter(({ productId }) => !lines.find((line) => line.productId === productId)?.active);
    if (archived.length > 0) {
      throw new AppError(422, 'PRODUCT_NOT_AVAILABLE', 'A product in the basket is no longer sold. Change the basket and try again.', {
        productIds: archived.map(({ productId }) => productId),
      });
    }
    const changed = lines.filter(({ productId, unitPrice }) => shown.get(productId) !== toCents(unitPrice));
    if (changed.length > 0) {
      throw new AppError(409, 'PRICE_CHANGED', 'A price changed. Check the new total with the customer.', {
        items: changed.map(({ productId, name, unitPrice }) => ({ productId, name, unitPrice })),
      });
    }
  }

  async function checkout(user, input) {
    const shopId = requireShop(user);
    return transaction(async (client) => {
      const hold = await reservations.lockById(client, input.reservationId);
      if (!hold || hold.cashierId !== user.id) throw new AppError(404, 'NOT_FOUND', 'This reservation does not exist.');

      const earlier = await sales.findByRequestId(client, input.requestId);
      if (earlier) {
        checkSameSale(earlier, user, input);
        return { created: false, sale: await receipt(client, earlier.id) };
      }
      checkHold(hold, shopId);

      const items = await reservations.sumItems(client, [hold.id]);
      await stock.lockStock(client, shopId, items.map(({ productId }) => productId));
      const lines = await sales.findSaleLines(client, items);
      checkLines(items, lines, input.shown);

      const sale = await sales.insertSale(client, { ...input, cashierId: user.id, shopId });
      if (!sale) throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'This request ID was already used for a different sale.');
      await sales.insertSaleItems(client, sale.id, lines);
      await stock.sellReserved(client, shopId, items);
      await stock.insertSaleMovements(client, { shopId, saleId: sale.id, actorId: user.id, items });
      await reservations.setStatus(client, [hold.id], 'COMMITTED');

      const total = totalOf(lines);
      await writeAudit(client, {
        actorId: user.id, shopId, operation: 'SALE_COMPLETED', entityType: 'SALE', entityId: sale.id,
        metadata: { total, paymentMethod: sale.paymentMethod },
      });
      await addEvent(client, {
        type: 'SaleCompleted', aggregateId: sale.id, shopId,
        payload: { saleId: sale.id, shopId, completedAt: sale.completedAt, lines: items },
      });
      return { created: true, sale: await receipt(client, sale.id) };
    });
  }

  return { checkout };
}
