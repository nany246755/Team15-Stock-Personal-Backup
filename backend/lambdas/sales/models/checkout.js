import { invalid, uuid } from './validation.js';

const METHODS = ['CASH', 'CARD_MACHINE'];
const PRICE = /^\d{1,10}(\.\d{1,2})?$/;
const MAX_REFERENCE = 40;

export const toCents = (price) => Math.round(Number(price) * 100);

function reference(value, method) {
  if (method === 'CASH' || value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.length > MAX_REFERENCE) throw invalid(`The payment reference can have at most ${MAX_REFERENCE} characters.`);
  // Card numbers must never be stored.
  if (value.replace(/\D/g, '').length >= 13) throw invalid('This looks like a card number. Enter the reference from the machine receipt.');
  return value.trim() || null;
}

export function parseCheckout(body) {
  const requestId = uuid(body?.requestId, 'requestId');
  const reservationId = uuid(body.reservationId, 'reservationId');
  const { paymentMethod, paymentConfirmed, externalPaymentReference, prices } = body;
  if (!METHODS.includes(paymentMethod)) throw invalid('paymentMethod must be CASH or CARD_MACHINE.');
  if (paymentConfirmed !== true) throw invalid('Confirm the payment first.');
  if (!Array.isArray(prices) || prices.length === 0 || prices.length > 100) throw invalid('Send the price shown for every item.');

  const shown = new Map();
  for (const line of prices) {
    const productId = uuid(line?.productId, 'productId');
    if (!PRICE.test(String(line.unitPrice))) throw invalid('Every unitPrice must be an amount such as 12.50.');
    shown.set(productId, toCents(line.unitPrice));
  }
  return {
    requestId, reservationId, paymentMethod, shown,
    externalPaymentReference: reference(externalPaymentReference, paymentMethod),
  };
}
