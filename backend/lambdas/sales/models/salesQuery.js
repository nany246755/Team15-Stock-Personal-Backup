import { fromCursor, limitOf, text } from './paging.js';
import { invalid, uuid } from './validation.js';

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

function instant(value, name) {
  const found = text(value, name);
  if (found && (!ISO.test(found) || Number.isNaN(Date.parse(found)))) throw invalid(`${name} must be a date and time with a timezone.`);
  return found;
}

// "from" is included, "to" is not.
export function parseSalesQuery(query) {
  const from = instant(query.from, 'from');
  const to = instant(query.to, 'to');
  if (from && to && Date.parse(from) >= Date.parse(to)) throw invalid('from must be before to.');
  const paymentMethod = text(query.paymentMethod, 'paymentMethod');
  if (paymentMethod && !['CASH', 'CARD_MACHINE'].includes(paymentMethod)) throw invalid('paymentMethod must be CASH or CARD_MACHINE.');
  const search = (text(query.search, 'search') ?? '').trim().replace(/^#/, '').toLowerCase();
  if (search.length > 100) throw invalid('search can have at most 100 characters.');
  const shopId = text(query.shopId, 'shopId');
  return {
    from, to, paymentMethod, search, limit: limitOf(query),
    shopId: shopId && uuid(shopId, 'shopId'),
    ...fromCursor(text(query.cursor, 'cursor')),
  };
}
