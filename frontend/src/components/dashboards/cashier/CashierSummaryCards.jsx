import Icon from '../../ui/Icon.jsx';
import { formatMoney, toCents } from '../../../pages/sales/shared/money.js';

// Selling amounts and counts only. Profit and cost are for the Owner's reports.
export default function CashierSummaryCards({ today }) {
  const cards = [
    { icon: 'cash', label: "Today's sales", value: formatMoney(toCents(today.salesAmount)), note: 'Your completed sales, before refunds', main: true },
    { icon: 'receipt', label: 'Completed transactions', value: today.transactions, note: 'Sales you finished today' },
    { icon: 'return', label: 'Returns today', value: today.returns, note: 'Returns you started today' },
    { icon: 'clock', label: 'Active reservations', value: today.activeReservations, note: 'Your holds still running' },
  ];
  return (
    <section aria-label="Today's summary">
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(({ icon, label, value, note, main }) => (
          <li key={label} className={`card flex items-start gap-4 p-5 ${main ? 'border-marigold ring-2 ring-marigold/40' : ''}`}>
            <span className={`grid size-12 shrink-0 place-items-center rounded-xl ${main ? 'bg-marigold' : 'bg-marigold-wash'}`}><Icon name={icon} className="size-6" /></span>
            <div className="min-w-0">
              <p className="font-semibold text-muted">{label}</p>
              <p className="mt-1 text-3xl font-extrabold tabular-nums break-words">{value}</p>
              <p className="mt-1 text-sm text-muted">{note}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
