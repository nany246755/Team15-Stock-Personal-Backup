import { shopFor } from '../../../shared/auth/authenticate.js';
import { AppError } from '../../../shared/errors/AppError.js';
import { toSale } from '../models/sale.js';
import { toCursor } from '../models/paging.js';

export function createSalesHistoryService({ pool, sales }) {
  async function list(user, query) {
    const filter = { ...query, shopId: shopFor(user, query.shopId) };
    const [found, summary] = await Promise.all([sales.findPage(pool, filter), sales.findSummary(pool, filter)]);
    const page = found.slice(0, query.limit);
    const lines = Map.groupBy(await sales.findLines(pool, page.map(({ id }) => id)), ({ saleId }) => saleId);
    return {
      sales: page.map((sale) => toSale(sale, lines.get(sale.id) ?? [])),
      nextCursor: found.length > page.length ? toCursor(page.at(-1)) : null,
      summary,
    };
  }

  async function get(user, id) {
    const sale = await sales.findById(pool, id, shopFor(user, null));
    if (!sale) throw new AppError(404, 'NOT_FOUND', 'This sale is not in this shop.');
    return toSale(sale, await sales.findLines(pool, [id]));
  }

  return { list, get };
}
