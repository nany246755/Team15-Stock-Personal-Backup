import { requireShop } from '../../../shared/auth/authenticate.js';

const RECENT_SALES = 5;
const STOCK_ALERTS = 10;

// Everything on the cashier's dashboard. The shop always comes from the signed-in user, never from the request.
export function createSalesDashboardService({ pool, dashboard, timezone, clock }) {
  async function cashier(user) {
    const shopId = requireShop(user);
    const day = await dashboard.findDay(pool, { now: clock(), timezone });
    const [shop, today, reservations, recentSales, alerts] = await Promise.all([
      dashboard.findShop(pool, shopId),
      dashboard.findToday(pool, { cashierId: user.id, shopId, from: day.from, to: day.to }),
      dashboard.findActiveReservations(pool, { cashierId: user.id, shopId }),
      dashboard.findRecentSales(pool, { shopId, limit: RECENT_SALES }),
      dashboard.findStockAlerts(pool, { shopId, limit: STOCK_ALERTS }),
    ]);
    return {
      cashier: { id: user.id, name: user.name, role: user.role },
      shop,
      day: { date: day.date, timezone, from: day.from, to: day.to },
      today: { ...today, activeReservations: reservations.length },
      reservations,
      recentSales,
      stockAlerts: {
        totalCount: alerts[0]?.totalCount ?? 0,
        items: alerts.map(({ totalCount, ...alert }) => alert),
      },
    };
  }

  return { cashier };
}
