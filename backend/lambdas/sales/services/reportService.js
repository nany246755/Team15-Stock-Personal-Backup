import { AppError } from '../../../shared/errors/AppError.js';
import { toCsv, toSummary } from '../models/report.js';

export function createReportService({ pool, reports, timezone, clock }) {
  async function findShops(shopId) {
    const shops = await reports.findShops(pool);
    if (shopId && !shops.some(({ id }) => id === shopId)) throw new AppError(404, 'NOT_FOUND', 'This shop does not exist.');
    return shops;
  }

  const boundsOf = (month) => reports.findBounds(pool, { month, timezone, now: clock() });

  async function overview({ month, shopId }) {
    const [shops, { from, to, previousFrom, previousTo }] = await Promise.all([findShops(shopId), boundsOf(month)]);
    const [now, before] = await Promise.all([
      reports.sumByShop(pool, { from, to, shopId: null }),
      reports.sumByShop(pool, { from: previousFrom, to: previousTo, shopId }),
    ]);
    const byShop = new Map(now.map((row) => [row.shopId, row]));
    return {
      month, timezone,
      summary: toSummary(byShop.get(shopId)),
      previous: { from: previousFrom, to: previousTo, summary: toSummary(before.find((row) => row.shopId === null)) },
      shops: shops.map(({ id, name }) => ({ id, name, summary: toSummary(byShop.get(id)) })),
    };
  }

  async function products({ month, shopId }) {
    const [, { from, to }] = await Promise.all([findShops(shopId), boundsOf(month)]);
    const rows = await reports.sumByProduct(pool, { from, to, shopId });
    return rows.map(({ productId, name, sku, category, ...sums }) => ({ productId, name, sku, category, ...toSummary(sums) }));
  }

  async function trends({ endMonth, count, shopId }) {
    await findShops(shopId);
    const rows = await reports.sumByMonth(pool, { endMonth, count, timezone, shopId });
    return rows.map(({ month, ...sums }) => ({ month, ...toSummary(sums) }));
  }

  async function exportCsv({ month, shopId }) {
    const [shops, rows] = await Promise.all([findShops(shopId), products({ month, shopId })]);
    return toCsv(month, shops.find(({ id }) => id === shopId)?.name ?? 'All shops', rows);
  }

  return { overview, products, trends, exportCsv };
}
