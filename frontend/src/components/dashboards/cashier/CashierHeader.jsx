import Icon from '../../ui/Icon.jsx';
import { greeting, longDate } from '../../../pages/dashboards/CashierDashboard/cashierDashboard.js';

const ROLE_NAMES = { CASHIER: 'Cashier' };

// Name, role and shop come from the signed-in account. The shop is set by the Owner and cannot be changed here.
export default function CashierHeader({ cashier, shop, day, updatedAt, refreshing, onRefresh }) {
  return (
    <section aria-labelledby="dashboard-title" className="relative isolate overflow-hidden rounded-3xl bg-midnight px-6 py-7 text-white sm:px-9 sm:py-8">
      <span aria-hidden="true" className="absolute -top-24 -right-16 -z-10 size-72 rounded-full bg-marigold/15" />
      <span aria-hidden="true" className="absolute -right-28 -bottom-32 -z-10 size-72 rounded-full border-[14px] border-marigold/40" />
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div className="min-w-0">
          <p className="font-semibold text-marigold">Cashier dashboard</p>
          <h1 id="dashboard-title" className="mt-1 text-3xl font-extrabold tracking-tight break-words sm:text-4xl">{greeting(cashier.name)}</h1>
          <ul className="mt-5 flex flex-wrap gap-2.5">
            <li className="flex items-center gap-2 rounded-xl bg-white/10 px-3.5 py-2">
              <Icon name="store" className="size-5 text-marigold" />
              <span><span className="text-white/75">Assigned shop: </span><span className="font-semibold">{shop.name}</span></span>
              <Icon name="lock" className="size-4 text-white/60" />
              <span className="sr-only">(set by the Owner, cannot be changed)</span>
            </li>
            <li className="flex items-center gap-2 rounded-xl bg-white/10 px-3.5 py-2">
              <Icon name="calendar" className="size-5 text-marigold" /><time dateTime={day.date} className="font-semibold">{longDate(day.date)}</time>
            </li>
            <li className="flex items-center gap-2 rounded-xl bg-marigold px-3.5 py-2 font-bold text-midnight">
              <Icon name="user" className="size-5" />{ROLE_NAMES[cashier.role] ?? cashier.role}
            </li>
          </ul>
        </div>
        <div className="flex items-center gap-3">
          {updatedAt && <p className="text-sm text-white/70" aria-live="polite">Updated {updatedAt}</p>}
          <button type="button" onClick={onRefresh} disabled={refreshing}
            className="press flex min-h-11 items-center gap-2 rounded-xl border border-white/25 px-4 font-semibold hover:bg-white/10 disabled:opacity-60">
            <Icon name="refresh" className={`size-5 ${refreshing ? 'motion-safe:animate-spin' : ''}`} />{refreshing ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>
    </section>
  );
}
