// GET /api/dashboard/cashier on the Sales Lambda. The backend finds the cashier and their shop from
// the signed-in account; nothing about the shop is sent from here.
// Answer: { cashier, shop, day, today, reservations, recentSales, stockAlerts: { totalCount, items } }
export const getCashierDashboard = (api) => api.get('/dashboard/cashier');
