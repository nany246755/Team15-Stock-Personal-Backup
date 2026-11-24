import { Link } from 'react-router-dom';
import Icon from '../../ui/Icon.jsx';
import { formatMoney, toCents } from '../../../pages/sales/shared/money.js';
import { receiptNumber, SALE_STATUS, saleWhen } from '../../../pages/dashboards/CashierDashboard/cashierDashboard.js';

function Status({ status }) {
  const { label, className } = SALE_STATUS[status] ?? SALE_STATUS.COMPLETED;
  return <span className={`inline-flex rounded-full px-3 py-1 text-sm font-bold whitespace-nowrap ${className}`}>{label}</span>;
}

const details = (id) => `/sales/history?sale=${encodeURIComponent(id)}`;
const items = (count) => `${count} ${count === 1 ? 'item' : 'items'}`;

// View only: a completed sale is never edited or deleted.
export default function RecentSalesTable({ sales, day }) {
  return (
    <section aria-labelledby="recent-title" className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <h2 id="recent-title" className="flex items-center gap-3 text-xl font-bold"><Icon name="receipt" />Recent sales</h2>
        <Link to="/sales/history" className="btn-outline">View all sales<Icon name="next" className="size-5" /></Link>
      </div>

      {sales.length === 0 ? (
        <p className="px-6 py-12 text-center text-lg text-muted">No sales in your shop yet.</p>
      ) : (
        <>
          <table className="w-full text-left max-md:hidden">
            <thead className="bg-counter text-sm font-bold">
              <tr>
                {['Receipt', 'Date & time', 'Items', 'Total', 'Status'].map((name) => <th key={name} scope="col" className="px-5 py-3">{name}</th>)}
                <th scope="col" className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {sales.map((sale) => (
                <tr key={sale.id}>
                  <td className="px-5 py-3.5 font-semibold tabular-nums">{receiptNumber(sale.id)}</td>
                  <td className="px-5 py-3.5 whitespace-nowrap">{saleWhen(sale.completedAt, day)}</td>
                  <td className="px-5 py-3.5 tabular-nums">{sale.itemCount}</td>
                  <td className="px-5 py-3.5 font-bold whitespace-nowrap tabular-nums">{formatMoney(toCents(sale.total))}</td>
                  <td className="px-5 py-3.5"><Status status={sale.status} /></td>
                  <td className="px-5 py-3.5 text-right">
                    <Link to={details(sale.id)} className="press inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 font-semibold whitespace-nowrap hover:bg-counter"
                      aria-label={`View details of sale ${receiptNumber(sale.id)}`}>View details<Icon name="next" className="size-4" /></Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <ul className="divide-y divide-line md:hidden">
            {sales.map((sale) => (
              <li key={sale.id}>
                <Link to={details(sale.id)} className="flex items-center gap-3 px-5 py-4 hover:bg-counter" aria-label={`View details of sale ${receiptNumber(sale.id)}`}>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2"><span className="font-bold tabular-nums">{receiptNumber(sale.id)}</span><Status status={sale.status} /></span>
                    <span className="mt-1 block text-sm text-muted">{saleWhen(sale.completedAt, day)} · {items(sale.itemCount)}</span>
                  </span>
                  <span className="font-bold whitespace-nowrap tabular-nums">{formatMoney(toCents(sale.total))}</span>
                  <Icon name="next" className="size-5 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
