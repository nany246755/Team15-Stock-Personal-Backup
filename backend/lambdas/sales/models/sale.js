import { toCents } from './checkout.js';

export const totalOf = (lines) =>
  (lines.reduce((sum, { unitPrice, quantity }) => sum + toCents(unitPrice) * quantity, 0) / 100).toFixed(2);

// What a person may see of a sale. Cost is never read for it.
export function toSale({ id, shopId, shopName, cashierName, paymentMethod, externalPaymentReference, completedAt }, lines) {
  return {
    id, shopId, shopName, cashierName, paymentMethod, externalPaymentReference, completedAt,
    total: totalOf(lines),
    items: lines.map(({ saleId, ...line }) => line),
  };
}
