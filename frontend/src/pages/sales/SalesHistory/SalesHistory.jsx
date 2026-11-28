import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useSalesApi } from '../../../hooks/useSalesApi.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../shared/Modal.jsx';
import PageTitle from '../shared/PageTitle.jsx';
import Filters from './Filters.jsx';
import PeriodSummary from './PeriodSummary.jsx';
import SaleDetails from './SaleDetails.jsx';
import SaleList from './SaleList.jsx';
import { presetRange, toInstants } from './salesHistory.js';

const PAGE = 20;
const nothing = { sales: [], summary: { count: 0, units: 0, amount: '0', cash: '0', card: '0' }, paymentMethod: '' };

export default function SalesHistory() {
  const salesApi = useSalesApi();
  const [filters, setFilters] = useState({ ...presetRange('week'), paymentMethod: '', search: '' });
  const [limit, setLimit] = useState(PAGE);
  const [{ sales, summary, paymentMethod }, setData] = useState(nothing);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  // ?sale=<id> opens one sale, for example from the dashboard's View details.
  const [params] = useSearchParams();
  const linkedId = params.get('sale');
  const [chosenId, setChosenId] = useState(linkedId);
  const [linked, setLinked] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    if (!linkedId) return undefined;
    let current = true;
    setChosenId(linkedId);
    salesApi.getSale(linkedId).then((sale) => {
      if (!current) return;
      setLinked(sale);
      if (!window.matchMedia('(min-width: 64rem)').matches) setDialogOpen(true);
    }).catch((problem) => { if (current) setError(problem.message); });
    return () => { current = false; };
  }, [linkedId, salesApi]);

  const invalidRange = Boolean(filters.from && filters.to && filters.from > filters.to);

  useEffect(() => {
    if (invalidRange) return undefined;
    let current = true;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const data = await salesApi.listSales({
          ...toInstants(filters),
          paymentMethod: filters.paymentMethod,
          search: filters.search,
          limit,
        });
        if (!current) return;
        setData({ ...data, paymentMethod: filters.paymentMethod });
        setError('');
      } catch (problem) {
        if (current) setError(problem.message);
      } finally {
        if (current) setLoading(false);
      }
    }, 150);
    return () => { current = false; clearTimeout(timer); };
  }, [filters, limit, invalidRange, attempt, salesApi]);

  function changeFilters(change) {
    setFilters((current) => ({ ...current, ...change }));
    setLimit(PAGE);
  }

  function select(id) {
    setChosenId(id);
    if (!window.matchMedia('(min-width: 64rem)').matches) setDialogOpen(true);
  }

  const selected = sales.find((sale) => sale.id === chosenId) ?? (linked?.id === chosenId ? linked : null) ?? sales[0];

  return (
    <div className="sales-grid">
      <main className="grid min-w-0 gap-5">
        <PageTitle icon="history" title="Sales history">Completed sales in this shop.</PageTitle>

        <PeriodSummary summary={summary} paymentMethod={paymentMethod} />
        <Filters filters={filters} invalidRange={invalidRange} onChange={changeFilters} />

        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error/30 bg-white px-5 py-3.5 text-lg font-semibold text-error">
            <span className="flex items-center gap-3"><Icon name="alert" />{error}</span>
            <button type="button" className="btn-outline text-midnight" onClick={() => setAttempt((count) => count + 1)}>Try again</button>
          </div>
        )}

        <SaleList
          sales={sales}
          count={summary.count}
          loading={loading}
          selectedId={selected?.id}
          onSelect={select}
          onMore={() => setLimit((count) => count + PAGE)}
        />
      </main>

      <aside aria-label="Receipt" className="card side-panel max-lg:hidden">
        {selected ? <SaleDetails sale={selected} /> : (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center">
            <span className="grid size-28 place-items-center rounded-full bg-marigold-wash"><Icon name="history" className="size-14 text-marigold" /></span>
            <p className="text-xl font-bold">{loading ? 'Loading sales…' : 'No receipt to show'}</p>
          </div>
        )}
      </aside>

      {dialogOpen && selected && (
        <Modal label="Receipt" onClose={() => setDialogOpen(false)}>
          <SaleDetails sale={selected} onClose={() => setDialogOpen(false)} />
        </Modal>
      )}
    </div>
  );
}
