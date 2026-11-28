import { useEffect, useState } from 'react';
import { useSalesApi } from '../../../hooks/useSalesApi.js';
import Icon from '../../../components/ui/Icon.jsx';
import { formatMoney } from '../shared/money.js';
import Pictures from '../shared/Pictures.jsx';
import { receiptNumber, saleTotal } from '../SalesHistory/salesHistory.js';
import { dateTime, returnable } from './returns.js';

export default function FindSale({ onChoose }) {
  const salesApi = useSalesApi();
  const [search, setSearch] = useState('');
  const [sales, setSales] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const data = await salesApi.listSales({ search, limit: 12 });
        if (!current) return;
        setSales(data.sales);
        setError('');
      } catch (problem) {
        if (current) setError(problem.message);
      } finally {
        if (current) setLoading(false);
      }
    }, 150);
    return () => { current = false; clearTimeout(timer); };
  }, [search, attempt, salesApi]);

  return (
    <section aria-label="Find the sale" className="card @container overflow-hidden">
      <div className="grid gap-4 p-4 sm:p-5">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-2xl font-extrabold">Find the sale</h2>
          <p role="status" className="text-muted">{loading ? 'Loading…' : search ? `${sales.length} found` : 'Latest sales'}</p>
        </div>
        <div className="relative">
          <label htmlFor="return-search" className="sr-only">Receipt number, product, SKU or card reference</label>
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-4 size-7 -translate-y-1/2" />
          <input id="return-search" type="search" value={search} autoComplete="off" onChange={(event) => setSearch(event.target.value)}
            placeholder="Receipt number, product, SKU or card reference"
            className="h-14 w-full rounded-xl border-2 border-marigold bg-white pr-4 pl-14 text-lg text-ellipsis placeholder:text-muted focus:border-midnight" />
        </div>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4 font-semibold text-error">
          {error}<button type="button" className="btn-outline text-midnight" onClick={() => setAttempt((count) => count + 1)}>Try again</button>
        </div>
      )}
      <ul>
        {sales.map((sale) => {
          const left = sale.items.reduce((total, item) => total + returnable(item), 0);
          return (
            <li key={sale.id} className="border-t border-line">
              <button type="button" disabled={left === 0} onClick={() => onChoose(sale)}
                className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 px-5 py-3.5 text-left transition-colors duration-150 not-disabled:hover:bg-marigold-wash disabled:opacity-55 @2xl:grid-cols-[9rem_minmax(0,1fr)_8rem_7.5rem]">
                <span className="@max-2xl:order-3"><Pictures items={sale.items} /></span>
                <span className="min-w-0">
                  <span className="block text-lg font-bold tabular-nums">{receiptNumber(sale)}</span>
                  <span className="block text-sm text-muted">{dateTime(sale.completedAt)}</span>
                </span>
                <span className="font-semibold @max-2xl:order-4 @max-2xl:text-right">{left === 0 ? 'Nothing left' : `${left} to return`}</span>
                <span className="text-right text-lg font-extrabold tabular-nums @max-2xl:order-2">{formatMoney(saleTotal(sale))}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {sales.length === 0 && !loading && !error && (
        <div className="flex flex-col items-center gap-3 border-t border-line px-6 py-16 text-center">
          <span className="grid size-24 place-items-center rounded-full bg-marigold-wash"><Icon name="search" className="size-12 text-marigold" /></span>
          <p className="text-lg font-bold">No sale in this shop matches “{search}”</p>
          <p className="text-muted">Check the receipt. A sale from another shop must be returned there.</p>
        </div>
      )}
    </section>
  );
}
