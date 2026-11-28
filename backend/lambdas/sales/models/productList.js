import { limitOf, text } from './paging.js';
import { invalid } from './validation.js';

const MAX_SEARCH = 100;
const BARCODE = /^[0-9A-Za-z-]{1,64}$/;

// GET /api/sales/products?search=milk&limit=100  Search by name or SKU, or an exact barcode.
export function parseProductQuery(query) {
  const search = (text(query.search, 'search') ?? '').trim().toLowerCase();
  if (search.length > MAX_SEARCH) throw invalid(`search can have at most ${MAX_SEARCH} characters.`);
  return { search, limit: limitOf({ limit: query.limit ?? '100' }) };
}

export function parseBarcode(value) {
  const barcode = String(value ?? '').trim();
  if (!BARCODE.test(barcode)) throw invalid('A barcode has only letters, digits and dashes.');
  return barcode;
}
