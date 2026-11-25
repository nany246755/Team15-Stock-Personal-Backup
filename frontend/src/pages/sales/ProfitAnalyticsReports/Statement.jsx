import { formatMoney, toCents } from '../shared/money.js';
import { formatPercent, monthName } from './reports.js';

const panelClass = 'card side-panel max-2xl:static max-2xl:h-auto max-2xl:min-h-0';

const Line = ({ label, value, minus, strong }) => (
  <div className={`flex justify-between gap-4 py-1.5 ${strong ? 'mt-1 border-t border-midnight pt-2.5 text-lg font-bold' : ''}`}>
    <dt>{label}</dt>
    <dd className="whitespace-nowrap tabular-nums">{minus && Number(value) !== 0 ? '− ' : ''}{formatMoney(toCents(value))}</dd>
  </div>
);

export default function Statement({ data, onShop }) {
  if (!data) return <aside aria-label="Calculation" className={panelClass} />;
  const { summary, shops, month, shopId } = data;
  const largest = Math.max(1, ...shops.map((shop) => Math.abs(Number(shop.summary.grossProfit))));
  const place = shops.find((shop) => shop.id === shopId)?.name ?? 'All shops';
  return (
    <aside aria-label="Calculation" className={panelClass}>
      <div className="flex min-h-18 flex-col justify-center border-b border-line px-5 py-3">
        <h2 className="text-2xl font-extrabold">{monthName(month)}</h2>
        <p className="text-muted">{place}</p>
      </div>

      <div className="flex-1 lg:overflow-y-auto">
        <dl className="border-b border-line px-5 py-4">
          <Line label={`Sales, ${summary.unitsSold} items`} value={summary.sales} />
          <Line label={`Returns, ${summary.unitsReturned} items`} value={summary.returns} minus />
          <Line label="Net sales" value={summary.netSales} strong />
          <div className="h-3" />
          <Line label="Cost of items sold" value={summary.costSold} />
          <Line label="Cost of items returned" value={summary.costReturned} minus />
          <Line label="Net cost" value={summary.cost} strong />
        </dl>
        <div className="border-b border-line px-5 py-4">
          <p className="flex justify-between gap-4 font-semibold"><span>Cost of damaged returns</span><span className="whitespace-nowrap tabular-nums">{formatMoney(toCents(summary.damagedCost))}</span></p>
          <p className="mt-1 text-sm text-muted">Shown apart and not taken off gross profit. The warehouse decides whether these items are written off.</p>
        </div>
        <div className="px-5 py-4">
          <h3 className="text-lg font-bold">Gross profit by shop</h3>
          <ul className="mt-2 grid gap-1">
            {shops.map((shop) => {
              const profit = Number(shop.summary.grossProfit);
              return (
                <li key={shop.id}>
                  <button type="button" aria-pressed={shop.id === shopId} onClick={() => onShop(shop.id === shopId ? '' : shop.id)}
                    className="press -mx-3 block w-[calc(100%+1.5rem)] rounded-xl px-3 py-2.5 text-left hover:bg-counter aria-pressed:bg-marigold-wash">
                    <span className="flex justify-between gap-4 font-semibold"><span>{shop.name}</span><span className="tabular-nums">{formatMoney(toCents(shop.summary.grossProfit))}</span></span>
                    <span aria-hidden="true" className="mt-1.5 block h-2.5 bg-counter">
                      <span className={`block h-full rounded-r ${profit < 0 ? 'bg-error' : 'bg-midnight'}`} style={{ width: `${(Math.abs(profit) / largest) * 100}%` }} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      <div className="bg-midnight p-5 text-white">
        <p className="flex justify-between text-white/85"><span>Gross margin</span><span className="tabular-nums">{formatPercent(summary.margin)}</span></p>
        <p className="mt-1 flex items-baseline justify-between gap-4">
          <span className="text-xl font-bold whitespace-nowrap max-sm:text-lg">Gross profit</span>
          <span className="text-3xl font-extrabold whitespace-nowrap tabular-nums text-marigold max-xl:text-2xl">{formatMoney(toCents(summary.grossProfit))}</span>
        </p>
      </div>
    </aside>
  );
}
