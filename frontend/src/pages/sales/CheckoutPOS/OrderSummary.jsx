import { basketTotal } from './basket.js';
import { formatMoney, toCents } from '../shared/money.js';
import Icon from '../../../components/ui/Icon.jsx';
import ProductArt from '../../../components/ui/ProductArt.jsx';
import Stepper from '../shared/Stepper.jsx';

export default function OrderSummary({ lines, lastId, busy, onQuantity, onRemove, onClear, onUndoClear, onPay }) {
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  const total = formatMoney(basketTotal(lines));
  return (
    <section id="order" aria-label="Order summary" className="card side-panel">
      <div className="flex min-h-18 items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h2 className="flex items-center gap-3 text-2xl font-extrabold"><Icon name="cart" className="size-7" />Order summary</h2>
        {lines.length > 0 && (
          <button type="button" disabled={busy} onClick={onClear}
            className="press flex min-h-11 items-center gap-2 rounded-xl border border-error/30 bg-error/5 px-3 font-semibold text-error not-disabled:hover:border-error disabled:opacity-45">
            <Icon name="trash" className="size-5" />Clear
          </button>
        )}
      </div>

      {lines.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 py-12 text-center">
          <span className="grid size-28 place-items-center rounded-full bg-marigold-wash"><Icon name="cart" className="size-14 text-marigold" /></span>
          <div>
            <p className="text-xl font-bold">The cart is empty</p>
            <p className="mt-1 text-muted">Scan a barcode or add a product from the list.</p>
          </div>
          {onUndoClear && <button type="button" className="btn-outline" onClick={onUndoClear}>Undo clear</button>}
        </div>
      ) : (
        <ul className="flex-1 divide-y divide-line lg:overflow-y-auto">
          {lines.map((line) => (
            <li key={line.id} className={`flex gap-4 px-5 py-4 ${line.id === lastId ? 'bg-marigold-wash' : ''}`}>
              <ProductArt name={line.name} category={line.category} />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <p className="pt-0.5 text-lg leading-snug font-bold">{line.name}</p>
                  <button type="button" disabled={busy} aria-label={`Remove ${line.name}`} onClick={() => onRemove(line.id)}
                    className="press -mt-2 -mr-3 grid size-11 shrink-0 place-items-center rounded-lg text-muted not-disabled:hover:bg-error/10 not-disabled:hover:text-error disabled:opacity-30">
                    <Icon name="close" className="size-5" />
                  </button>
                </div>
                <p className="text-sm text-muted tabular-nums">{line.quantity} × {formatMoney(toCents(line.sellingPrice))}</p>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <Stepper name={line.name} value={line.quantity} max={line.available} disabled={busy} onChange={(quantity) => onQuantity(line.id, quantity)} />
                  <span className="text-lg font-bold tabular-nums">{formatMoney(toCents(line.sellingPrice) * line.quantity)}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="bg-midnight p-5 text-white">
        <p className="flex justify-between text-white/80"><span>Items</span><span className="tabular-nums">{count}</span></p>
        <p className="mt-1 flex items-baseline justify-between gap-4">
          <span className="text-xl font-bold">Total</span>
          <span className="text-4xl font-extrabold whitespace-nowrap tabular-nums text-marigold max-sm:text-3xl">{total}</span>
        </p>
        <button type="button" disabled={busy || lines.length === 0} onClick={onPay} className="btn-marigold mt-4 w-full">
          <Icon name="card" />{busy ? 'Please wait…' : 'Take payment'}
        </button>
      </div>
    </section>
  );
}
