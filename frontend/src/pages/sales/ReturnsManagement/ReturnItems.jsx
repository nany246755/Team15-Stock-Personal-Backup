import Icon from '../../../components/ui/Icon.jsx';
import { formatMoney, toCents } from '../shared/money.js';
import ProductArt from '../../../components/ui/ProductArt.jsx';
import Stepper from '../shared/Stepper.jsx';
import { paymentLabel, receiptNumber } from '../SalesHistory/salesHistory.js';
import { conditions, dateTime, outcome, returnable } from './returns.js';

function history(item) {
  return [
    `${item.quantity} bought`,
    item.returnedQuantity > 0 && `${item.returnedQuantity} returned`,
    item.pendingQuantity > 0 && `${item.pendingQuantity} waiting for the Owner`,
  ].filter(Boolean).join(', ');
}

function ReturnItem({ item, value, disabled, onChange }) {
  const left = returnable(item);
  const quantity = value?.quantity ?? 0;
  return (
    <li className={`border-t border-line px-5 py-4 ${quantity ? 'bg-marigold-wash' : ''}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className={`flex min-w-48 flex-1 items-center gap-4 ${left ? '' : 'opacity-55'}`}>
          <ProductArt name={item.name} category={item.category} />
          <div className="min-w-0">
            <p className="text-lg leading-snug font-bold">{item.name}</p>
            <p className="text-sm text-muted tabular-nums">{formatMoney(toCents(item.sellingPrice))} each. {history(item)}</p>
          </div>
        </div>
        {left > 0 ? (
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted">up to {left}</span>
            <Stepper name={item.name} value={quantity} min={0} max={left} disabled={disabled} onChange={(next) => onChange(item.id, { quantity: next })} />
          </div>
        ) : <p className="font-semibold text-muted">Nothing left to return</p>}
      </div>

      {quantity > 0 && (
        <fieldset disabled={disabled} className="mt-4">
          <legend className="font-semibold">What condition {quantity === 1 ? 'is it' : 'are they'} in?</legend>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {conditions.map(([condition, label, icon]) => (
              <label key={condition} className="press flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-line bg-white px-2 font-semibold has-checked:border-midnight has-checked:bg-midnight has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-marigold max-sm:flex-col max-sm:gap-1 max-sm:py-2">
                <input type="radio" name={`condition-${item.id}`} className="sr-only" checked={value.condition === condition} onChange={() => onChange(item.id, { condition })} />
                <Icon name={icon} className="size-5" />{label}
              </label>
            ))}
          </div>
          {value.condition && <p className="mt-2 text-muted">{outcome({ condition: value.condition })}.</p>}
        </fieldset>
      )}
    </li>
  );
}

export default function ReturnItems({ sale, draft, disabled, onChange, onBack }) {
  return (
    <section aria-label="Choose items" className="card overflow-hidden">
      <div className="grid gap-4 bg-midnight p-5 text-white">
        <button type="button" disabled={disabled} onClick={onBack} className="press flex min-h-11 items-center gap-2 justify-self-start rounded-xl bg-white px-4 font-bold text-midnight not-disabled:hover:bg-marigold disabled:opacity-60">
          <Icon name="back" className="size-5" />Back to sales
        </button>
        <div>
          <h2 className="text-2xl font-extrabold tabular-nums">Receipt {receiptNumber(sale)}</h2>
          <p className="text-white/85">{dateTime(sale.completedAt)}, {paymentLabel(sale).toLowerCase()}, sold by {sale.cashierName}</p>
        </div>
      </div>
      <p className="px-5 py-4 text-muted">Set how many of each item came back. If the same product came back in two conditions, send one return for each condition.</p>
      <ul>
        {sale.items.map((item) => (
          <ReturnItem key={item.id} item={item} value={draft[item.id]} disabled={disabled} onChange={onChange} />
        ))}
      </ul>
    </section>
  );
}
