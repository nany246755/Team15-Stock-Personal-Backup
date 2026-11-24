import { Link } from 'react-router-dom';
import Icon from '../../ui/Icon.jsx';
import { STOCK_STATUS } from '../../../pages/dashboards/CashierDashboard/cashierDashboard.js';

// View only. Restocking and stock changes belong to Inventory (Zeinab).
export default function ShopStockAlerts({ alerts }) {
  const { items, totalCount } = alerts;
  return (
    <section aria-labelledby="alerts-title" className="card">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 id="alerts-title" className="flex items-center gap-3 text-xl font-bold"><Icon name="alert" />Stock alerts</h2>
        {totalCount > 0 && <span className="rounded-full bg-error/10 px-3 py-1 text-sm font-bold text-error">{totalCount}</span>}
      </div>
      {items.length === 0 ? (
        <p className="flex items-center gap-3 px-5 py-8 text-muted"><Icon name="check" className="size-5 text-stock" />No stock alerts for your shop.</p>
      ) : (
        <>
          <ul className="divide-y divide-line">
            {items.map((item) => {
              const status = STOCK_STATUS[item.status];
              return (
                <li key={item.productId} className="flex items-center gap-3 px-5 py-3.5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold" title={item.name}>{item.name}</p>
                    <p className="text-sm text-muted">{item.sku} · {item.available} available</p>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold whitespace-nowrap ${status.className}`}>
                    <span aria-hidden="true" className={`size-2 rounded-full ${status.dot}`} />{status.label}
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="border-t border-line px-5 py-3">
            <Link to="/sales/availability" className="press inline-flex min-h-11 items-center gap-2 rounded-xl px-2 font-semibold hover:bg-counter">
              {totalCount > items.length ? `See all ${totalCount} in product availability` : 'Check product availability'}<Icon name="next" className="size-5" />
            </Link>
          </div>
        </>
      )}
    </section>
  );
}
