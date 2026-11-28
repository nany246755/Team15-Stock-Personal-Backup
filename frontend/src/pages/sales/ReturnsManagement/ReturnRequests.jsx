import { useEffect, useState } from 'react';
import { useSalesApi } from '../../../hooks/useSalesApi.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../shared/Modal.jsx';
import { formatMoney } from '../shared/money.js';
import PageTitle from '../shared/PageTitle.jsx';
import Pictures from '../shared/Pictures.jsx';
import ReturnDecision from '../ReturnApprovals/ReturnDecision.jsx';
import ReturnDetails, { Status } from './ReturnDetails.jsx';
import { dateTime, returnNumber, statuses, unitsOf, valueOf } from './returns.js';

// The cashier's requests in their shop, or, for the Owner, every shop's requests with Approve and Reject.
export default function ReturnRequests({ tabs, version, owner = false, title = 'Returns', subtitle = 'Only sales made in this shop.' }) {
  const salesApi = useSalesApi();
  const [status, setStatus] = useState(owner ? 'PENDING' : '');
  const [{ returns, counts }, setData] = useState({ returns: [], counts: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [chosenId, setChosenId] = useState(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  useEffect(() => {
    let current = true;
    setLoading(true);
    salesApi.listReturns({ status })
      .then((data) => { if (current) { setData(data); setError(''); } })
      .catch((problem) => current && setError(problem.message))
      .finally(() => current && setLoading(false));
    return () => { current = false; };
  }, [status, version, attempt, salesApi]);

  function select(id) {
    setChosenId(id);
    if (!window.matchMedia('(min-width: 64rem)').matches) setDialogOpen(true);
  }

  const selected = returns.find((item) => item.id === chosenId) ?? returns[0];

  // After a decision the list reloads, so the counts and statuses come from the backend.
  const decided = (request) => {
    if (request) setChosenId(request.id);
    setAttempt((count) => count + 1);
  };
  const decision = (request) => (owner && request.status === 'PENDING'
    ? <ReturnDecision key={request.id} request={request} onDecided={decided} />
    : null);
  const all = Object.values(counts).reduce((total, count) => total + count, 0);

  return (
    <div className="sales-grid">
      <main className="grid min-w-0 gap-5">
        <PageTitle icon="return" title={title}>{subtitle}</PageTitle>
        {tabs}

        <div role="group" aria-label="Status" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[['', 'All requests', all], ...Object.entries(statuses).map(([key, { label }]) => [key, label, counts[key] ?? 0])].map(([key, label, count]) => (
            <button key={key} type="button" aria-pressed={status === key} onClick={() => setStatus(key)}
              className="press rounded-2xl border border-line bg-white p-4 text-left not-aria-pressed:hover:border-midnight aria-pressed:border-midnight aria-pressed:bg-midnight aria-pressed:text-white">
              <span className={`block text-4xl font-extrabold tabular-nums ${status === key ? 'text-marigold' : ''}`}>{count}</span>
              <span className="font-semibold">{label}</span>
            </button>
          ))}
        </div>

        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-error/30 bg-white px-5 py-3.5 text-lg font-semibold text-error">
            {error}<button type="button" className="btn-outline text-midnight" onClick={() => setAttempt((count) => count + 1)}>Try again</button>
          </div>
        )}

        <section aria-label="Requests" aria-busy={loading} className="card @container overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4">
            <h2 className="text-2xl font-extrabold">Requests</h2>
            <p role="status" className="text-muted">{loading ? 'Loading…' : `${returns.length} shown`}</p>
          </div>
          <ul>
            {returns.map((item) => {
              const units = unitsOf(item.items);
              return (
                <li key={item.id} className="border-t border-line">
                  <button type="button" aria-pressed={item.id === selected?.id} onClick={() => select(item.id)}
                    className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-3 border-l-4 border-l-transparent px-4 py-3.5 text-left transition-colors duration-150 not-aria-pressed:hover:bg-counter aria-pressed:border-l-marigold aria-pressed:bg-marigold-wash @2xl:grid-cols-[9rem_minmax(0,1fr)_11.5rem_7rem]">
                    <span className="@max-2xl:order-3"><Pictures items={item.items} /></span>
                    <span className="min-w-0">
                      <span className="block text-lg font-bold tabular-nums">{returnNumber(item.id)}</span>
                      <span className="block text-sm text-muted">{dateTime(item.requestedAt)}, {units} {units === 1 ? 'item' : 'items'}</span>
                    </span>
                    <span className="@max-2xl:order-4"><Status value={item.status} /></span>
                    <span className="text-right text-lg font-extrabold tabular-nums @max-2xl:order-2">{formatMoney(valueOf(item.items))}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          {returns.length === 0 && !loading && !error && (
            <div className="flex flex-col items-center gap-3 border-t border-line px-6 py-16 text-center">
              <span className="grid size-24 place-items-center rounded-full bg-marigold-wash"><Icon name="return" className="size-12 text-marigold" /></span>
              <p className="text-lg font-bold">No requests here</p>
              <p className="text-muted">{owner ? 'Nothing is waiting for you. Choose another status to see past decisions.' : 'Choose another status, or start a new return.'}</p>
            </div>
          )}
        </section>
      </main>

      <aside aria-label="Request details" className="card side-panel max-lg:hidden">
        {selected && <ReturnDetails request={selected} showShop={owner} actions={decision(selected)} />}
      </aside>

      {dialogOpen && selected && (
        <Modal label="Request details" onClose={() => setDialogOpen(false)}>
          <ReturnDetails request={selected} showShop={owner} actions={decision(selected)} onClose={() => setDialogOpen(false)} />
        </Modal>
      )}
    </div>
  );
}
