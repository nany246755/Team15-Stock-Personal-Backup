// The pages each role can open, first one is where they start.
// Change these when the shared dashboards and other pages exist.
export const ROLE_PAGES = {
  CASHIER: [['/dashboard', 'Dashboard', 'home'], ['/sales/checkout', 'Checkout', 'cart'], ['/sales/history', 'Sales history', 'history'], ['/sales/returns', 'Returns', 'return']],
  OWNER: [['/sales/reports', 'Profit reports', 'chart']],
};

export const homeFor = (role) => ROLE_PAGES[role]?.[0][0] ?? '/no-access';

// Pages a role may open that are not in the menu.
const MORE_PAGES = { CASHIER: ['/sales/availability'] };

// So that a person who signs in after someone else never lands on the other person's page.

export const canOpen = (role, path) => [...(ROLE_PAGES[role] ?? []), ...(MORE_PAGES[role] ?? []).map((page) => [page])].some(([page]) => path === page || path.startsWith(`${page}?`));
