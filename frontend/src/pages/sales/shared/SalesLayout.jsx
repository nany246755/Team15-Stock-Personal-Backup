import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../../hooks/useAuth.js';
import { ROLE_PAGES } from '../../../routes/roleHome.js';
import Icon from '../../../components/ui/Icon.jsx';

const ROLE_NAMES = { OWNER: 'Owner', PRODUCT_MANAGER: 'Product Manager', CASHIER: 'Cashier' };

export default function SalesLayout() {
  const { user, signOut } = useAuth();
  const pages = ROLE_PAGES[user.role] ?? [];

  return (
    <div className="min-h-dvh">
      <header className="bg-midnight text-white">
        <div className="mx-auto flex max-w-[92rem] flex-wrap items-center justify-between gap-x-8 gap-y-3 px-4 py-3 sm:px-8">
          <p className="flex items-center gap-3 text-lg font-bold">
            <span className="grid size-11 place-items-center rounded-xl bg-marigold text-midnight"><Icon name="store" /></span>
            <span className="max-sm:sr-only">Team 15 Shop</span>
          </p>
          {pages.length > 0 && (
            <nav aria-label="Pages" className="flex gap-2 max-md:order-last max-md:basis-full md:mr-auto">
              {pages.map(([to, label, icon]) => (
                <NavLink key={to} to={to}
                  className={({ isActive }) => `press flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 font-semibold max-md:flex-1 max-md:flex-col max-md:gap-0.5 max-md:px-2 max-md:py-1.5 max-md:text-sm ${isActive ? 'bg-marigold text-midnight' : 'text-white hover:bg-white/10'}`}>
                  <Icon name={icon} className="size-5" />{label}
                </NavLink>
              ))}
            </nav>
          )}
          <div className="flex min-w-0 items-center gap-2">
            <p className="flex min-w-0 items-center gap-3 rounded-xl bg-white/10 px-4 py-1.5">
              <Icon name="user" className="size-5 max-sm:hidden" />
              <span className="min-w-0 leading-tight">
                <span className="block max-w-48 truncate font-semibold" title={user.name}>{user.name}</span>
                <span className="block text-sm text-white/80">{ROLE_NAMES[user.role] ?? 'No role yet'}</span>
              </span>
            </p>
            <button type="button" onClick={signOut} className="press flex min-h-11 items-center gap-2 rounded-xl px-3 font-semibold hover:bg-white/10">
              <Icon name="signOut" className="size-5" /><span className="max-sm:sr-only">Sign out</span>
            </button>
          </div>
        </div>
      </header>
      <Outlet />
    </div>
  );
}
