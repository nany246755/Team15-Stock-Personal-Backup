import { Link } from 'react-router';
import Fact from '../shared/Fact.jsx';
import Icon from '../../../components/ui/Icon.jsx';
import { formatMoney, toCents } from '../shared/money.js';
import ProductArt from '../../../components/ui/ProductArt.jsx';
import { paymentIcon, paymentLabel, receiptNumber, returnedTotal, returnedUnits, saleTotal } from './salesHistory.js';
import { returnable } from '../ReturnsManagement/returns.js';

export default function SaleDetails({ sale, onClose }) {
  const returned = returnedUnits(sale);
  return (
    <>
      <div className="flex min-h-18 items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h2 className="text-2xl font-extrabold tabular-nums">Receipt {receiptNumber(sale)}</h2>
        {onClose && (
          <button type="button" aria-label="Close receipt" onClick={onClose} className="press -mr-2 grid size-11 shrink-0 place-items-center rounded-lg hover:bg-counter"><Icon name="close" /></button>
        )}
      </div>

      <div className="flex-1 lg:overflow-y-auto">
        <dl className="grid gap-3 border-b border-line px-5 py-4">
          <Fact icon="history" label="Date and time">{new Date(sale.completedAt).toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'short' })}</Fact>
          <Fact icon="user" label="Cashier">{sale.cashierName}</Fact>
          <Fact icon={paymentIcon(sale)} label="Payment">
            {paymentLabel(sale)}{sale.externalPaymentReference && `, ref. ${sale.externalPaymentReference}`}
          </Fact>
        </dl>
        <ul className="divide-y divide-line">
          {sale.items.map((item) => (
            <li key={item.id} className="flex items-center gap-4 px-5 py-3.5">
              <ProductArt name={item.name} category={item.category} />
              <div className="min-w-0 flex-1">
                <p className="text-lg leading-snug font-bold">{item.name}</p>
                <p className="text-sm text-muted tabular-nums">{item.quantity} × {formatMoney(toCents(item.sellingPrice))}</p>
                {item.returnedQuantity > 0 && (
                  <p className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-error"><Icon name="return" className="size-4" />{item.returnedQuantity} returned</p>
                )}
                {item.pendingQuantity > 0 && (
                  <p className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold"><Icon name="history" className="size-4" />{item.pendingQuantity} waiting for the Owner</p>
                )}
              </div>
              <span className="shrink-0 text-lg font-bold tabular-nums">{formatMoney(toCents(item.sellingPrice) * item.quantity)}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="bg-midnight p-5 text-white">
        <p className="flex items-baseline justify-between gap-4">
          <span className="text-xl font-bold">Total</span>
          <span className="text-4xl font-extrabold whitespace-nowrap tabular-nums text-marigold max-sm:text-3xl">{formatMoney(saleTotal(sale))}</span>
        </p>
        {returned > 0 && (
          <p className="mt-2 flex justify-between gap-4 text-white/85">
            <span>Returned later, {returned} {returned === 1 ? 'item' : 'items'}</span>
            <span className="tabular-nums">{formatMoney(returnedTotal(sale))}</span>
          </p>
        )}
        {sale.items.some((item) => returnable(item) > 0) && (
          <Link to={`/sales/returns?sale=${sale.id}`} className="btn-marigold mt-4 w-full"><Icon name="return" />Return items</Link>
        )}
      </div>
    </>
  );
}
