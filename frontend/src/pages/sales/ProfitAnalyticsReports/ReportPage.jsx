import { useEffect, useState } from 'react';
import { useSalesApi } from '../../../hooks/useSalesApi.js';
import Icon from '../../../components/ui/Icon.jsx';
import { formatMoney, toCents } from '../shared/money.js';
import PageTitle from '../shared/PageTitle.jsx';
import ProductProfit from './ProductProfit.jsx';
import Statement from './Statement.jsx';
import TrendChart from './TrendChart.jsx';
import { change, currentMonth, formatPercent, monthName, periodLabel } from './reports.js';

function Delta({ value, unit = '%', upIsGood = true, period }) {
  if (value === null) return <p className="mt-1 text-sm text-muted">Nothing to compare with</p>;
  const flat = Math.abs(value) < 0.05;
  const good = value > 0 === upIsGood;
  return (
    <p className={`mt-1 flex flex-wrap items-center gap-x-1 text-sm font-semibold ${flat ? 'text-muted' : good ? 'text-stock' : 'text-error'}`}>
      {!flat && <Icon name={value > 0 ? 'up' : 'down'} className="size-4" />}
      {flat ? 'No change' : `${Math.abs(value).toFixed(1)}${unit} ${value > 0 ? 'more' : 'less'}`}
      <span className="font-normal text-muted">than {period}</span>
    </p>
  );
}

const Tile = ({ label, value, children }) => (
  <div className="card p-4 sm:p-5">
    <dt className="font-semibold text-muted">{label}</dt>
    <dd><span className="block text-2xl font-extrabold tabular-nums">{value}</span>{children}</dd>
  </div>
);

export default function ReportPage() {
  const reportsApi = useSalesApi();
  const now = currentMonth();
  const [month, setMonth] = useState(now);
  const [shopId, setShopId] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    let current = true;
    setLoading(true);
    Promise.all([
      reportsApi.getOverview({ month, shopId }),
      reportsApi.getProducts({ month, shopId }),
      reportsApi.getTrends({ endMonth: now, shopId }),
    ])
      .then(([overview, products, months]) => {
        if (!current) return;
        setData({ ...overview, products, months, month, shopId });
        setError('');
      })
      .catch((problem) => current && setError(problem.message))
      .finally(() => current && setLoading(false));
    return () => { current = false; };
  }, [month, shopId, attempt, reportsApi]);

  async function download() {
    setExporting(true);
    try {
      // The mark at the start makes Excel read Arabic names correctly.
      const file = new Blob(['﻿', await reportsApi.exportCsv({ month, shopId })], { type: 'text/csv;charset=utf-8' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = `gross-profit-${month}${shopId ? `-${shopId}` : ''}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);
      setError('');
    } catch (problem) {
      setError(problem.message);
    } finally {
      setExporting(false);
    }
  }

  const months = data?.months ?? [];
  const summary = data?.summary;
  const before = data?.previous.summary;
  const period = data && periodLabel(data.previous, data.timezone);
  const select = 'select mt-1 h-12 w-full rounded-xl border-2 border-line bg-white px-4 text-lg font-semibold hover:border-midnight focus:border-midnight';

  return (
    <div className="sales-grid max-2xl:grid-cols-1">
      <main className="grid min-w-0 gap-5">
        <PageTitle icon="chart" title="Profit reports">Gross profit before overhead, from saved prices and costs.</PageTitle>

        <div className="card grid gap-4 p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end sm:p-5">
          <label className="font-semibold">Month
            <select value={month} onChange={(event) => setMonth(event.target.value)} className={select}>
              {(months.length ? [...months].reverse() : [{ month }]).map((row) => <option key={row.month} value={row.month}>{monthName(row.month)}</option>)}
            </select>
          </label>
          <label className="font-semibold">Shop
            <select value={shopId} onChange={(event) => setShopId(event.target.value)} className={select}>
              <option value="">All shops</option>
              {(data?.shops ?? []).map((shop) => <option key={shop.id} value={shop.id}>{shop.name}</option>)}
            </select>
          </label>
          <button type="button" className="btn-outline min-h-12 text-lg" disabled={exporting || !data?.products.length} onClick={download}>
            <Icon name="download" />{exporting ? 'Preparing…' : 'Export CSV'}
          </button>
        </div>

        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error/30 bg-white px-5 py-3.5 text-lg font-semibold text-error">
            <span className="flex items-center gap-3"><Icon name="alert" />{error}</span>
            <button type="button" className="btn-outline text-midnight" onClick={() => setAttempt((count) => count + 1)}>Try again</button>
          </div>
        )}

        {data && (
          <div className={`grid min-w-0 gap-5 transition-opacity duration-150 ${loading ? 'opacity-60' : ''}`}>
            <dl aria-label={`Totals for ${monthName(data.month)}`} className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-4">
              <Tile label="Gross profit" value={formatMoney(toCents(summary.grossProfit))}><Delta value={change(summary.grossProfit, before.grossProfit)} period={period} /></Tile>
              <Tile label="Net sales" value={formatMoney(toCents(summary.netSales))}><Delta value={change(summary.netSales, before.netSales)} period={period} /></Tile>
              <Tile label="Gross margin" value={formatPercent(summary.margin)}>
                <Delta value={summary.margin && before.margin ? summary.margin - before.margin : null} unit=" points" period={period} />
              </Tile>
              <Tile label="Returns" value={formatMoney(toCents(summary.returns))}><Delta value={change(summary.returns, before.returns)} upIsGood={false} period={period} /></Tile>
            </dl>

            <TrendChart months={months} selected={data.month} onSelect={setMonth} />
            <ProductProfit rows={data.products} loading={loading} />
          </div>
        )}
        {!data && !error && <p role="status" className="py-24 text-center text-lg text-muted">Loading the report…</p>}
      </main>

      <Statement data={data} onShop={setShopId} />
    </div>
  );
}
