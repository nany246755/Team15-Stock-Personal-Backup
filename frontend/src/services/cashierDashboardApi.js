import { getCashierDashboard as demoDashboard } from './salesDemoApi.js';

// shortcut: demo data until the backend accepts Floci sign-ins.
// Then this becomes: (api) => api.get('/dashboard/cashier'). The backend already sends this same shape:
// { cashier, shop, day, today, reservations, recentSales, stockAlerts: { totalCount, items } }
export const getCashierDashboard = (user) => demoDashboard(user);
