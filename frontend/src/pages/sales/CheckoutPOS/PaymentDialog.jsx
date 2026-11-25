import { useEffect, useRef } from 'react';
import { basketTotal } from './basket.js';
import { formatMoney, toCents } from '../shared/money.js';
import HoldTimer from './HoldTimer.jsx';
import Icon from '../../../components/ui/Icon.jsx';
import PaymentForm from './PaymentForm.jsx';

export default function PaymentDialog({ hold, sale, lines, busy, notice, onComplete, onChangeBasket, onExpire, onNewSale }) {
  const dialog = useRef(null);
  const open = () => { if (!dialog.current.open) dialog.current.showModal(); };
  // Every render: the browser can close it on a second Escape while the stock is still held.
  useEffect(open);

  function leave() {
    if (busy) open();
    else if (sale) onNewSale();
    else onChangeBasket();
  }

  function cancel(event) {
    event.preventDefault();
    leave();
  }

  const total = formatMoney(basketTotal(lines));
  return (
    <dialog ref={dialog} onCancel={cancel} onClose={leave} aria-labelledby="payment-title"
      className="dialog m-auto max-h-[calc(100dvh-1.5rem)] w-[min(36rem,calc(100%-1.5rem))] overflow-y-auto rounded-2xl bg-white text-midnight">
      {sale ? (
        <div className="p-6 sm:p-8">
          <div className="flex items-center gap-4">
            <span className="grid size-16 shrink-0 place-items-center rounded-full bg-marigold"><Icon name="check" className="size-9" /></span>
            <div>
              <h2 id="payment-title" className="text-3xl font-extrabold">Sale completed</h2>
              <p className="text-muted">{new Date(sale.completedAt).toLocaleString()}</p>
            </div>
          </div>
          <ul className="mt-6 divide-y divide-dashed divide-line border-y border-line">
            {lines.map((line) => (
              <li key={line.id} className="flex justify-between gap-4 py-3">
                <span><span className="font-bold tabular-nums">{line.quantity} ×</span> {line.name}</span>
                <span className="shrink-0 font-semibold tabular-nums">{formatMoney(toCents(line.sellingPrice) * line.quantity)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4">
            <span>
              {sale.paymentMethod === 'CASH' ? 'Paid in cash' : 'Paid by card machine'}
              {sale.externalPaymentReference && `, ref. ${sale.externalPaymentReference}`}
            </span>
            <span className="text-3xl font-extrabold tabular-nums">{total}</span>
          </p>
          <button type="button" autoFocus className="btn-marigold mt-6 w-full" onClick={onNewSale}>Start new sale</button>
        </div>
      ) : (
        <>
          <div className="bg-midnight p-6 text-white sm:px-8">
            <h2 id="payment-title" className="text-lg font-semibold text-white/85">Amount due</h2>
            <p className="text-5xl font-extrabold whitespace-nowrap tabular-nums text-marigold max-sm:text-4xl">{total}</p>
            <HoldTimer key={hold.id} expiresAt={hold.expiresAt} paused={busy} onExpire={onExpire} />
          </div>
          {notice && (
            <p role="alert" className="flex items-center gap-3 bg-error/10 px-6 py-3 font-semibold text-error sm:px-8">
              <Icon name="alert" />{notice}
            </p>
          )}
          <PaymentForm busy={busy} onComplete={onComplete} onChangeBasket={onChangeBasket} />
        </>
      )}
    </dialog>
  );
}
