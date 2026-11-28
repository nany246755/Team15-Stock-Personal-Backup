import Fact from '../shared/Fact.jsx';
import Icon from '../../../components/ui/Icon.jsx';
import { formatMoney, toCents } from '../shared/money.js';
import ProductArt from '../../../components/ui/ProductArt.jsx';
import { conditionLabel, dateTime, outcome, returnNumber, statuses, valueOf } from './returns.js';

export function Status({ value }) {
  const { label, icon, style } = statuses[value] ?? { label: value, icon: 'history', style: 'bg-counter text-midnight' };
  return (
    <span className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-bold whitespace-nowrap ${style}`}>
      <Icon name={icon} className="size-4" />{label}
    </span>
  );
}

const notes = {
  PENDING: 'Stock has not changed. Keep the items apart from the shelf until the Owner decides.',
  PROCESSED: 'The Owner approved this return and stock was updated at the same time.',
  REJECTED: 'The Owner rejected this return. Stock did not change.',
};

export default function ReturnDetails({ request, onClose, showShop = false, actions = null }) {
  return (
    <>
      <div className="flex min-h-18 items-center justify-between gap-3 border-b border-line px-5 py-3">
        <h2 className="text-2xl font-extrabold tabular-nums">Return {returnNumber(request.id)}</h2>
        {onClose && (
          <button type="button" aria-label="Close request" onClick={onClose} className="press -mr-2 grid size-11 shrink-0 place-items-center rounded-lg hover:bg-counter"><Icon name="close" /></button>
        )}
      </div>

      <div className="flex-1 lg:overflow-y-auto">
        <div className="border-b border-line px-5 py-4">
          <Status value={request.status} />
          <p className="mt-2">{notes[request.status] ?? ''}</p>
        </div>
        <dl className="grid gap-3 border-b border-line px-5 py-4">
          {showShop && request.shopName && <Fact icon="home" label="Shop">{request.shopName}</Fact>}
          <Fact icon="store" label="Original receipt">{returnNumber(request.saleId)}</Fact>
          <Fact icon="user" label="Requested by">{request.requestedBy}, {dateTime(request.requestedAt)}</Fact>
          <Fact icon="return" label="Reason">{request.reason}</Fact>
          {request.reviewedBy && (
            <Fact icon={statuses[request.status]?.icon ?? 'history'} label="Owner decision">
              {request.reviewedBy}, {dateTime(request.reviewedAt)}
              {request.decisionReason && <span className="block font-normal">{request.decisionReason}</span>}
            </Fact>
          )}
        </dl>
        <ul className="divide-y divide-line">
          {request.items.map((item) => (
            <li key={item.id} className="flex items-center gap-4 px-5 py-3.5">
              <ProductArt name={item.name} category={item.category} />
              <div className="min-w-0 flex-1">
                <p className="text-lg leading-snug font-bold">{item.quantity} × {item.name}</p>
                <p className="text-sm text-muted">{conditionLabel(item.condition)}. {outcome(item, request.status)}.</p>
              </div>
              <span className="shrink-0 text-lg font-bold tabular-nums">{formatMoney(toCents(item.sellingPrice) * item.quantity)}</span>
            </li>
          ))}
        </ul>
        {actions}
      </div>

      <p className="flex items-baseline justify-between gap-4 bg-midnight p-5 text-white">
        <span className="text-xl font-bold max-sm:text-lg">Return value</span>
        <span className="text-4xl font-extrabold whitespace-nowrap tabular-nums text-marigold max-sm:text-3xl">{formatMoney(valueOf(request.items))}</span>
      </p>
    </>
  );
}
