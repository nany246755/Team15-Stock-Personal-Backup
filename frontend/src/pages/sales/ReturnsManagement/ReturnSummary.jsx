import Icon from '../../../components/ui/Icon.jsx';
import { formatMoney, toCents } from '../shared/money.js';
import ProductArt from '../../../components/ui/ProductArt.jsx';
import { conditionLabel, valueOf } from './returns.js';

const reasons = ['Wrong item', 'Damaged or faulty', 'Expired', 'Changed their mind'];

export default function ReturnSummary({ items, started, reason, received, missing, busy, onReason, onReceived, onSubmit }) {
  return (
    <form id="return-request" aria-label="Return request" onSubmit={onSubmit} className="card side-panel">
      <div className="flex min-h-18 items-center border-b border-line px-5 py-3">
        <h2 className="flex items-center gap-3 text-2xl font-extrabold"><Icon name="return" className="size-7" />Return request</h2>
      </div>

      {items.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-8 py-12 text-center">
          <span className="grid size-28 place-items-center rounded-full bg-marigold-wash"><Icon name="return" className="size-14 text-marigold" /></span>
          <div>
            <p className="text-xl font-bold">{started ? 'No items chosen' : 'Find the sale first'}</p>
            <p className="mt-1 text-muted">{started ? 'Use the plus button next to each returned item.' : 'Search the receipt number, or pick one of the latest sales.'}</p>
          </div>
        </div>
      ) : (
        <div className="flex-1 lg:overflow-y-auto">
          <ul className="divide-y divide-line border-b border-line">
            {items.map((item) => (
              <li key={item.id} className="flex items-center gap-4 px-5 py-3">
                <ProductArt name={item.name} category={item.category} className="size-12" />
                <div className="min-w-0 flex-1">
                  <p className="leading-snug font-bold">{item.quantity} × {item.name}</p>
                  <p className={`text-sm ${item.condition ? 'text-muted' : 'font-semibold text-error'}`}>{item.condition ? conditionLabel(item.condition) : 'Choose the condition'}</p>
                </div>
                <span className="shrink-0 font-bold tabular-nums">{formatMoney(toCents(item.sellingPrice) * item.quantity)}</span>
              </li>
            ))}
          </ul>
          <div className="p-5">
            <label htmlFor="return-reason" className="font-bold">Why is it returned?</label>
            <div className="mt-2 flex flex-wrap gap-2">
              {reasons.map((text) => (
                <button key={text} type="button" aria-pressed={reason === text} disabled={busy} onClick={() => onReason(text)} className="chip px-4">{text}</button>
              ))}
            </div>
            <textarea id="return-reason" rows="2" maxLength={300} value={reason} disabled={busy} onChange={(event) => onReason(event.target.value)}
              className="mt-3 w-full rounded-xl border-2 border-line bg-white px-4 py-3 text-lg focus:border-midnight" />
            <label className="mt-2 flex min-h-12 items-center gap-3 text-lg font-medium">
              <input type="checkbox" className="size-6 shrink-0 accent-midnight" checked={received} disabled={busy} onChange={(event) => onReceived(event.target.checked)} />
              I have the items and checked them
            </label>
          </div>
        </div>
      )}

      <div className="bg-midnight p-5 text-white">
        <p className="flex items-baseline justify-between gap-4">
          <span className="text-xl font-bold max-sm:text-lg">Return value</span>
          <span className="text-4xl font-extrabold whitespace-nowrap tabular-nums text-marigold max-sm:text-3xl">{formatMoney(valueOf(items))}</span>
        </p>
        <button disabled={Boolean(missing) || busy} aria-describedby="return-missing" className="btn-marigold mt-4 w-full">{busy ? 'Sending…' : 'Send to Owner'}</button>
        <p id="return-missing" className="mt-2 min-h-6 text-center text-white/85">{started ? missing : ''}</p>
      </div>
    </form>
  );
}
