import { useState } from 'react';
import Icon from '../../../components/ui/Icon.jsx';
import { formatMoney, toCents } from '../shared/money.js';
import ProductArt from '../../../components/ui/ProductArt.jsx';
import { formatPercent, sortRows } from './reports.js';

const columns = [
  ['name', 'Product', 'text-left'],
  ['unitsSold', 'Sold', 'text-right'],
  ['netSales', 'Net sales', 'text-right @max-2xl:hidden'],
  ['cost', 'Net cost', 'text-right @max-2xl:hidden'],
  ['grossProfit', 'Gross profit', 'text-right'],
  ['margin', 'Margin', 'text-right @max-md:hidden'],
];

export default function ProductProfit({ rows, loading }) {
  const [sort, setSort] = useState({ key: 'grossProfit', descending: true });
  const sorted = sortRows(rows, sort.key, sort.descending);
  const largest = Math.max(1, ...rows.map((row) => Math.abs(Number(row.grossProfit))));

  const press = (key) => setSort((current) => ({
    key,
    descending: current.key === key ? !current.descending : key !== 'name',
  }));

  return (
    <section aria-labelledby="products-title" aria-busy={loading} className="card @container overflow-hidden">
      <div className="flex items-baseline justify-between gap-4 px-5 py-4">
        <h2 id="products-title" className="text-2xl font-extrabold">Profit by product</h2>
        <p role="status" className="text-muted">{loading ? 'Loading…' : `${rows.length} products`}</p>
      </div>
      {rows.length > 0 ? (
        <table className="w-full tabular-nums">
          <thead className="bg-counter">
            <tr>
              {columns.map(([key, label, style]) => (
                <th key={key} scope="col" aria-sort={sort.key === key ? (sort.descending ? 'descending' : 'ascending') : undefined} className={`p-0 first:pl-5 last:pr-5 ${style}`}>
                  <button type="button" onClick={() => press(key)} className={`inline-flex min-h-11 items-center gap-1 px-2 font-bold first:pl-0 hover:underline ${key === 'name' ? 'pl-0' : ''}`}>
                    {label}
                    <Icon name={sort.key === key && !sort.descending ? 'up' : 'down'} className={`size-4 ${sort.key === key ? '' : 'opacity-25'}`} />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => {
              const loss = Number(row.grossProfit) < 0;
              return (
                <tr key={row.id} className="border-t border-line">
                  <th scope="row" className="py-3 pl-5 text-left font-normal">
                    <span className="flex items-center gap-4">
                      <ProductArt name={row.name} category={row.category} className="size-12 @max-md:hidden" />
                      <span className="min-w-0">
                        <span className="block text-lg leading-snug font-bold">{row.name}</span>
                        <span className="block text-sm text-muted">{row.sku}</span>
                      </span>
                    </span>
                  </th>
                  <td className="px-2 text-right">
                    {row.unitsSold}
                    {row.unitsReturned > 0 && <span className="block text-sm whitespace-nowrap text-error">{row.unitsReturned} returned</span>}
                  </td>
                  <td className="px-2 text-right whitespace-nowrap @max-2xl:hidden">{formatMoney(toCents(row.netSales))}</td>
                  <td className="px-2 text-right whitespace-nowrap @max-2xl:hidden">{formatMoney(toCents(row.cost))}</td>
                  <td className="px-2 text-right whitespace-nowrap @max-md:pr-5">
                    <span className={`block text-lg font-bold ${loss ? 'text-error' : ''}`}>{formatMoney(toCents(row.grossProfit))}</span>
                    <span aria-hidden="true" className="mt-1 ml-auto block h-2 w-28 overflow-hidden rounded-r bg-counter">
                      <span className={`block h-full rounded-r ${loss ? 'bg-error' : 'bg-midnight'}`} style={{ width: `${(Math.abs(Number(row.grossProfit)) / largest) * 100}%` }} />
                    </span>
                    {loss && <span className="mt-1 flex items-center justify-end gap-1 text-sm font-semibold text-error"><Icon name="alert" className="size-4" />Sold at a loss</span>}
                  </td>
                  <td className="pr-5 pl-2 text-right font-semibold @max-md:hidden">{formatPercent(row.margin)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : !loading && <p className="border-t border-line px-6 py-16 text-center text-lg font-bold">No sales in this month</p>}
    </section>
  );
}
