import { useState } from 'react';
import Icon from '../../../components/ui/Icon.jsx';
import { looksLikeCardNumber } from './basket.js';

const methods = [['CASH', 'Cash', 'cash'], ['CARD_MACHINE', 'Card machine', 'card']];

export default function PaymentForm({ busy, onComplete, onChangeBasket }) {
  const [method, setMethod] = useState('CASH');
  const [confirmed, setConfirmed] = useState(false);
  const [reference, setReference] = useState('');
  const isCard = method === 'CARD_MACHINE';
  const cardNumber = isCard && looksLikeCardNumber(reference);

  function submit(event) {
    event.preventDefault();
    if (!confirmed || cardNumber) return;
    onComplete({
      paymentMethod: method,
      paymentConfirmed: true,
      externalPaymentReference: isCard ? reference.trim() || null : null,
    });
  }

  return (
    <form onSubmit={submit} className="p-6 sm:px-8">
      <fieldset disabled={busy}>
        <legend className="text-xl font-bold">How is the customer paying?</legend>
        <div className="mt-4 grid grid-cols-2 gap-3">
          {methods.map(([value, label, icon]) => (
            <label key={value} className="press flex min-h-24 flex-col justify-between gap-2 rounded-xl border-2 border-line p-4 text-lg font-semibold has-checked:border-midnight has-checked:bg-marigold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-marigold sm:flex-row sm:items-center sm:justify-start sm:gap-4">
              <Icon name={icon} className="size-8" />
              <span className="flex items-center gap-3">
                <input
                  type="radio"
                  name="method"
                  className="size-5 accent-midnight focus-visible:shadow-none focus-visible:outline-none"
                  autoFocus={value === 'CASH'}
                  checked={method === value}
                  onChange={() => { setMethod(value); setConfirmed(false); setReference(''); }}
                />
                {label}
              </span>
            </label>
          ))}
        </div>

        {isCard && (
          <div className="mt-5">
            <label htmlFor="reference" className="block font-semibold">Machine reference (optional)</label>
            <input
              id="reference"
              value={reference}
              maxLength={40}
              autoComplete="off"
              onChange={(event) => setReference(event.target.value)}
              aria-describedby="reference-help"
              aria-invalid={cardNumber}
              className={`mt-2 h-12 w-full rounded-xl border-2 px-4 text-lg ${cardNumber ? 'border-error' : 'border-line focus:border-midnight'}`}
            />
            <p id="reference-help" aria-live="polite" className={`mt-2 flex items-start gap-2 ${cardNumber ? 'font-semibold text-error' : 'text-muted'}`}>
              {cardNumber && <Icon name="alert" className="size-6" />}
              {cardNumber ? 'This looks like a card number. Enter the reference from the machine receipt.' : 'Never enter a card number.'}
            </p>
          </div>
        )}

        <label className="mt-5 flex min-h-12 items-center gap-3 text-lg font-medium">
          <input type="checkbox" className="size-6 accent-midnight" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          {isCard ? 'The card machine approved the payment' : 'I received the cash'}
        </label>

        <div className="mt-5 flex flex-col gap-3 sm:flex-row-reverse">
          <button disabled={!confirmed || cardNumber} className="btn-marigold sm:flex-1">
            {busy ? 'Please wait…' : 'Complete sale'}
          </button>
          <button type="button" onClick={onChangeBasket} className="btn-outline min-h-14 text-lg">
            Change basket
          </button>
        </div>
      </fieldset>
    </form>
  );
}
