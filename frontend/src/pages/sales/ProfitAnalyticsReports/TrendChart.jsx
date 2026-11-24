import { useState } from 'react';
import { formatMoney, toCents } from '../shared/money.js';
import { axisNumber, currentMonth, formatPercent, metrics, monthName, monthShort, scale } from './reports.js';

const show = (metric, value) => (metric === 'margin' ? formatPercent(value) : formatMoney(toCents(value)));

export default function TrendChart({ months, selected, onSelect }) {
  const [metric, setMetric] = useState('grossProfit');
  const [active, setActive] = useState(null);
  const { min, max, ticks } = scale(months.map((row) => Number(row[metric] ?? 0)));
  const place = (value) => ((value - min) / (max - min)) * 100;
  const zero = place(0);

  return (
    <section aria-labelledby="trend-title" className="rounded-2xl bg-midnight p-5 text-white sm:p-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="trend-title" className="text-2xl font-extrabold">{metrics[metric].label} by month</h2>
          <p className="text-white/85">In {metrics[metric].unit}. Press a month to open its report.</p>
        </div>
        <div role="group" aria-label="Measure" className="flex flex-wrap gap-2">
          {Object.entries(metrics).map(([key, { label }]) => (
            <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}
              className="press min-h-11 rounded-full border border-white/40 px-4 font-semibold not-aria-pressed:hover:bg-white/10 aria-pressed:border-marigold aria-pressed:bg-marigold aria-pressed:text-midnight">
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-8 flex">
        <div aria-hidden="true" className="relative h-60 w-12 shrink-0">
          {ticks.map((tick) => (
            <span key={tick} className="absolute right-3 translate-y-1/2 text-sm text-white/75 tabular-nums" style={{ bottom: `${place(tick)}%` }}>{axisNumber(tick, max)}</span>
          ))}
        </div>
        <div className="relative h-60 min-w-0 flex-1">
          {ticks.map((tick) => (
            <span key={tick} aria-hidden="true" className={`absolute inset-x-0 h-px ${tick === 0 ? 'bg-white/60' : 'bg-white/15'}`} style={{ bottom: `${place(tick)}%` }} />
          ))}
          <ul className="absolute inset-0 flex">
            {months.map((row, index) => {
              const value = Number(row[metric] ?? 0);
              const chosen = row.month === selected;
              const negative = value < 0;
              const top = place(Math.max(value, 0));
              const side = index < 2 ? 'left-0' : index > months.length - 3 ? 'right-0' : 'left-1/2 -translate-x-1/2';
              return (
                <li key={row.month} className="relative flex-1">
                  <button
                    type="button"
                    aria-pressed={chosen}
                    aria-label={`${monthName(row.month)}, ${metrics[metric].label} ${show(metric, row[metric])}`}
                    onClick={() => onSelect(row.month)}
                    onPointerEnter={() => setActive(row.month)}
                    onPointerLeave={() => setActive(null)}
                    onFocus={() => setActive(row.month)}
                    onBlur={() => setActive(null)}
                    className="absolute inset-0 rounded-lg hover:bg-white/8"
                  >
                    <span
                      className={`absolute left-1/2 w-6 -translate-x-1/2 ${negative ? 'rounded-b bg-error-light' : `rounded-t ${chosen ? 'bg-marigold' : 'bg-white/50'}`}`}
                      style={{ bottom: `${negative ? place(value) : zero}%`, height: `${Math.abs(place(value) - zero)}%` }}
                    />
                    {chosen && (
                      <span className="absolute left-1/2 mb-1.5 -translate-x-1/2 font-bold whitespace-nowrap tabular-nums max-sm:text-sm" style={{ bottom: `${top}%` }}>
                        {metric === 'margin' ? formatPercent(row.margin) : Math.round(value).toLocaleString('en-US')}
                      </span>
                    )}
                  </button>
                  {active === row.month && (
                    <dl className={`pointer-events-none absolute bottom-full z-10 mb-1 grid w-60 grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-xl bg-white p-4 text-sm text-midnight shadow-lg ${side}`}>
                      <dt className="col-span-2 text-base font-bold">{monthName(row.month)}</dt>
                      <dt className="text-muted">Net sales</dt><dd className="text-right font-semibold tabular-nums">{formatMoney(toCents(row.netSales))}</dd>
                      <dt className="text-muted">Net cost</dt><dd className="text-right font-semibold tabular-nums">{formatMoney(toCents(row.cost))}</dd>
                      <dt className="text-muted">Gross profit</dt><dd className="text-right font-bold tabular-nums">{formatMoney(toCents(row.grossProfit))}</dd>
                      <dt className="text-muted">Gross margin</dt><dd className="text-right font-semibold tabular-nums">{formatPercent(row.margin)}</dd>
                    </dl>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <div aria-hidden="true" className="mt-3 ml-12 flex text-center">
        {months.map((row) => (
          <span key={row.month} className={`flex-1 leading-tight ${row.month === selected ? 'font-bold' : 'text-white/75'}`}>
            {monthShort(row.month)}
            {row.month === currentMonth() && <span className="block text-sm">so far</span>}
          </span>
        ))}
      </div>

      <details className="mt-5 border-t border-white/20 pt-3">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold underline underline-offset-4">Show these months as a table</summary>
        <div className="overflow-x-auto">
          <table className="mt-2 w-full text-left tabular-nums">
            <thead><tr className="border-b border-white/30">
              {['Month', 'Net sales', 'Net cost', 'Gross profit', 'Margin'].map((head, index) => <th key={head} scope="col" className={`py-2 pr-4 font-semibold last:pr-0 ${index ? 'text-right' : ''}`}>{head}</th>)}
            </tr></thead>
            <tbody>
              {months.map((row) => (
                <tr key={row.month} className="border-b border-white/15 whitespace-nowrap">
                  <th scope="row" className="py-2 pr-4 font-semibold">{monthName(row.month)}</th>
                  {[row.netSales, row.cost, row.grossProfit].map((value, index) => <td key={index} className="py-2 pr-4 text-right">{formatMoney(toCents(value))}</td>)}
                  <td className="py-2 text-right">{formatPercent(row.margin)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
