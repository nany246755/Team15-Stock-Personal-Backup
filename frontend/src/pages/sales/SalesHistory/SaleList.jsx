import Icon from '../../../components/ui/Icon.jsx';
import { formatMoney } from '../shared/money.js';
import Pictures from '../shared/Pictures.jsx';
import { dayLabel, groupByDay, paymentIcon, paymentLabel, receiptNumber, returnLabel, saleTime, saleTotal, saleUnits } from './salesHistory.js';

function SaleRow({ sale, selected, onSelect }) {
  const units = saleUnits(sale);
  const returned = returnLabel(sale);
  return (
    <li className="border-t border-line">
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onSelect(sale.id)}
        className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 border-l-4 px-4 py-3.5 text-left transition-colors duration-150 @2xl:grid-cols-[9rem_minmax(0,1fr)_9.5rem_7.5rem] ${selected ? 'border-l-marigold bg-marigold-wash' : 'border-l-transparent hover:bg-counter'}`}
      >
        <span className="@max-2xl:order-3"><Pictures items={sale.items} /></span>
        <span className="min-w-0">
          <span className="flex flex-wrap items-baseline gap-x-3">
            <span className="text-lg font-bold tabular-nums">{saleTime(sale)}</span>
            <span className="font-semibold tabular-nums">{receiptNumber(sale)}</span>
          </span>
          <span className="block text-sm text-muted">{units} {units === 1 ? 'item' : 'items'}, sold by {sale.cashierName}</span>
        </span>
        <span className="flex flex-col items-start gap-1 @max-2xl:order-4 @max-2xl:items-end">
          <span className="flex items-center gap-2 font-semibold whitespace-nowrap"><Icon name={paymentIcon(sale)} className="size-5" />{paymentLabel(sale)}</span>
          {returned && <span className="flex items-center gap-1.5 text-sm font-semibold text-error"><Icon name="return" className="size-4" />{returned}</span>}
        </span>
        <span className="text-right text-lg font-extrabold tabular-nums @max-2xl:order-2">{formatMoney(saleTotal(sale))}</span>
      </button>
    </li>
  );
}

export default function SaleList({ sales, count, loading, selectedId, onSelect, onMore }) {
  return (
    <section aria-label="Sales" aria-busy={loading} className="card @container overflow-hidden">
      <div className="flex items-center justify-between px-5 py-4">
        <h2 className="text-2xl font-extrabold">Sales</h2>
        <p role="status" className="text-muted">{loading ? 'Loading…' : `Showing ${sales.length} of ${count}`}</p>
      </div>
      {groupByDay(sales).map(([key, daySales]) => (
        <div key={key}>
          <h3 className="border-t border-line bg-counter px-5 py-2.5 font-bold">{dayLabel(key)}</h3>
          <ul>
            {daySales.map((sale) => (
              <SaleRow key={sale.id} sale={sale} selected={sale.id === selectedId} onSelect={onSelect} />
            ))}
          </ul>
        </div>
      ))}
      {sales.length === 0 && !loading && (
        <div className="flex flex-col items-center gap-3 border-t border-line px-6 py-16 text-center">
          <span className="grid size-24 place-items-center rounded-full bg-marigold-wash"><Icon name="history" className="size-12 text-marigold" /></span>
          <p className="text-lg font-bold">No sales match these filters</p>
          <p className="text-muted">Choose other dates, another payment type, or clear the search.</p>
        </div>
      )}
      {sales.length < count && (
        <div className="border-t border-line p-4">
          <button type="button" className="btn-outline w-full" disabled={loading} onClick={onMore}>Show more sales</button>
        </div>
      )}
    </section>
  );
}
