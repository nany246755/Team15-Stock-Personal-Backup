import Icon from '../../../components/ui/Icon.jsx';
import { dayKey, presetRange } from './salesHistory.js';

const presets = [['today', 'Today'], ['yesterday', 'Yesterday'], ['week', 'Last 7 days'], ['all', 'All dates']];
const payments = [['', 'All payments'], ['CASH', 'Cash'], ['CARD_MACHINE', 'Card machine']];

const dateField = 'h-11 w-full rounded-xl border-2 border-line bg-white px-3 focus:border-midnight aria-invalid:border-error';

export default function Filters({ filters, invalidRange, onChange }) {
  const today = dayKey(new Date());
  return (
    <section aria-label="Filters" className="card grid gap-4 p-4 sm:p-5">
      <div className="relative">
        <label htmlFor="sale-search" className="sr-only">Receipt number, product, SKU or card reference</label>
        <Icon name="search" className="pointer-events-none absolute top-1/2 left-4 size-7 -translate-y-1/2 text-muted" />
        <input id="sale-search" type="search" value={filters.search} autoComplete="off"
          onChange={(event) => onChange({ search: event.target.value })}
          placeholder="Search receipt number, product, SKU or card reference"
          className="h-14 w-full rounded-xl border-2 border-line bg-white pr-4 pl-14 text-lg text-ellipsis placeholder:text-muted focus:border-midnight" />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div role="group" aria-label="Dates" className="flex flex-wrap gap-2">
          {presets.map(([value, label]) => {
            const range = presetRange(value);
            const active = range.from === filters.from && range.to === filters.to;
            return <button key={value} type="button" aria-pressed={active} className="chip" onClick={() => onChange(range)}>{label}</button>;
          })}
        </div>
        <div className="grid grid-cols-2 gap-3 max-sm:w-full">
          <label className="text-sm font-semibold">From
            <input type="date" value={filters.from} max={today} aria-invalid={invalidRange} aria-describedby="range-error"
              onChange={(event) => onChange({ from: event.target.value })} className={dateField} />
          </label>
          <label className="text-sm font-semibold">To
            <input type="date" value={filters.to} max={today} aria-invalid={invalidRange} aria-describedby="range-error"
              onChange={(event) => onChange({ to: event.target.value })} className={dateField} />
          </label>
        </div>
      </div>
      <p id="range-error" role="alert" className="flex items-center gap-2 font-semibold text-error empty:hidden">
        {invalidRange && <><Icon name="alert" className="size-5" />The From date is after the To date. Change one of them.</>}
      </p>

      <div role="group" aria-label="Payment" className="flex flex-wrap gap-2 border-t border-line pt-4">
        {payments.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={filters.paymentMethod === value}
            className="chip" onClick={() => onChange({ paymentMethod: value })}>{label}</button>
        ))}
      </div>
    </section>
  );
}
