import { useEffect, useState } from 'react';
import { useSalesApi } from '../../../hooks/useSalesApi.js';
import { STOCK_STATUS, stockStatus } from '../../dashboards/CashierDashboard/cashierDashboard.js';
import Icon from '../../../components/ui/Icon.jsx';
import { formatMoney, toCents } from '../shared/money.js';
import PageTitle from '../shared/PageTitle.jsx';

function Status({ product }) {
  const { label, className, dot } = STOCK_STATUS[stockStatus(product)];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold whitespace-nowrap ${className}`}>
      <span aria-hidden="true" className={`size-2 rounded-full ${dot}`} />{label}
    </span>
  );
}

// Read only: stock in the cashier's own shop. Nothing can be changed here; Inventory (Zeinab) changes stock.
export default function ProductAvailability() {
  const salesApi = useSalesApi();
  const [search, setSearch] = useState('');
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const found = await salesApi.listProducts(search);
        if (!current) return;
        setProducts(found);
        setError('');
      } catch (problem) {
        if (current) setError(problem.message);
      } finally {
        if (current) setLoading(false);
      }
    }, 200);
    return () => { current = false; clearTimeout(timer); };
  }, [search, attempt, salesApi]);

  return (
    <main className="mx-auto grid max-w-[92rem] gap-6 px-4 py-6 sm:px-8">
      <PageTitle icon="search" title="Product availability">Stock in your shop. View only.</PageTitle>

      <div className="card p-5">
        <label htmlFor="availability-search" className="sr-only">Search by name, SKU or barcode</label>
        <div className="relative">
          <Icon name="search" className="pointer-events-none absolute top-1/2 left-4 size-6 -translate-y-1/2 text-muted" />
          <input id="availability-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} autoFocus
            placeholder="Search by name, SKU or barcode" className="h-14 w-full rounded-xl border-2 border-line bg-white pr-4 pl-13 text-lg focus:border-midnight" />
        </div>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error/30 bg-white px-5 py-3.5 text-lg font-semibold text-error">
          <span className="flex items-center gap-3"><Icon name="alert" />{error}</span>
          <button type="button" className="btn-outline text-midnight" onClick={() => setAttempt((count) => count + 1)}>Try again</button>
        </div>
      )}

      <section aria-labelledby="availability-title" aria-busy={loading} className="card overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
          <h2 id="availability-title" className="text-xl font-bold">Products</h2>
          <p className="text-muted" aria-live="polite">{loading ? 'Searching…' : `${products.length} found`}</p>
        </div>
        {!loading && products.length === 0 ? (
          <p className="px-6 py-12 text-center text-lg text-muted">No product matches “{search}”.</p>
        ) : (
          <>
            <table className="w-full text-left max-md:hidden">
              <thead className="bg-counter text-sm font-bold">
                <tr>{['Product', 'SKU', 'Barcode', 'Price', 'Available', 'Status'].map((name) => <th key={name} scope="col" className="px-5 py-3">{name}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-line">
                {products.map((product) => (
                  <tr key={product.id}>
                    <td className="px-5 py-3.5 font-semibold">{product.name}</td>
                    <td className="px-5 py-3.5">{product.sku}</td>
                    <td className="px-5 py-3.5 tabular-nums text-muted">{product.barcode}</td>
                    <td className="px-5 py-3.5 font-bold whitespace-nowrap tabular-nums">{formatMoney(toCents(product.sellingPrice))}</td>
                    <td className="px-5 py-3.5 text-lg font-bold tabular-nums">{Math.max(product.available, 0)}</td>
                    <td className="px-5 py-3.5"><Status product={product} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="divide-y divide-line md:hidden">
              {products.map((product) => (
                <li key={product.id} className="flex items-center gap-3 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{product.name}</p>
                    <p className="text-sm text-muted">{product.sku} · {formatMoney(toCents(product.sellingPrice))}</p>
                  </div>
                  <div className="grid justify-items-end gap-1">
                    <span className="text-lg font-bold tabular-nums">{Math.max(product.available, 0)}</span>
                    <Status product={product} />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </main>
  );
}
