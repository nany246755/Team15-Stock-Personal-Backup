import Icon from '../../../components/ui/Icon.jsx';
import { formatMoney, toCents } from '../shared/money.js';

// Yellow means the payment type is included by the filter, white means it is not.
function Payment({ icon, label, amount, color }) {
  return (
    <div className="flex items-center gap-3">
      <span className={`grid size-10 place-items-center rounded-lg text-midnight ${color}`}><Icon name={icon} className="size-5" /></span>
      <div><dt className="text-sm text-white/85">{label}</dt><dd className="text-lg font-bold tabular-nums">{formatMoney(amount)}</dd></div>
    </div>
  );
}

export default function PeriodSummary({ summary, paymentMethod }) {
  const cash = toCents(summary.cash);
  const card = toCents(summary.card);
  const color = (method) => (!paymentMethod || paymentMethod === method ? 'bg-marigold' : 'bg-white');
  return (
    <section aria-label="Totals for these filters" className="@container rounded-2xl bg-midnight p-5 text-white sm:p-7">
      <div className="grid gap-6 @2xl:grid-cols-[auto_minmax(0,1fr)] @2xl:items-end @2xl:gap-6">
        <div>
          <p className="font-semibold text-white/85">Sold, before returns</p>
          <p className="text-5xl font-extrabold whitespace-nowrap tabular-nums text-marigold max-sm:text-4xl">{formatMoney(toCents(summary.amount))}</p>
          <p className="mt-1 text-lg tabular-nums">
            {summary.count} {summary.count === 1 ? 'sale' : 'sales'}, {summary.units} {summary.units === 1 ? 'item' : 'items'}
          </p>
        </div>
        <div>
          <div aria-hidden="true" className="flex h-4 gap-1 overflow-hidden rounded-full bg-white/20 has-[span]:bg-transparent">
            {cash > 0 && <span className={color('CASH')} style={{ flexGrow: cash }} />}
            {card > 0 && <span className={color('CARD_MACHINE')} style={{ flexGrow: card }} />}
          </div>
          <dl className="mt-3 flex flex-wrap justify-between gap-x-3 gap-y-2">
            <Payment icon="cash" label="Cash" amount={cash} color={color('CASH')} />
            <Payment icon="card" label="Card machine" amount={card} color={color('CARD_MACHINE')} />
          </dl>
        </div>
      </div>
    </section>
  );
}
