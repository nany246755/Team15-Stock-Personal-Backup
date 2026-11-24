import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import * as salesApi from '../../../services/salesDemoApi.js';
import Icon from '../../../components/ui/Icon.jsx';
import Modal from '../shared/Modal.jsx';
import PageTitle from '../shared/PageTitle.jsx';
import FindSale from './FindSale.jsx';
import ReturnItems from './ReturnItems.jsx';
import ReturnSummary from './ReturnSummary.jsx';
import { draftItems, missingStep, returnNumber, unitsOf } from './returns.js';

export default function NewReturn({ tabs, onSent, onShowRequests }) {
  const [params, setParams] = useSearchParams();
  const [loadedSale, setLoadedSale] = useState(null);
  const [draft, setDraft] = useState({});
  const [reason, setReason] = useState('');
  const [received, setReceived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(null);
  const requestId = useRef('');
  const saleId = params.get('sale');
  // The address decides which sale is open, so Back, refresh and links all work.
  const sale = saleId && loadedSale?.id === saleId ? loadedSale : null;

  // A changed return is a new request. A retry of the same return keeps its ID.
  useEffect(() => {
    requestId.current = crypto.randomUUID();
  }, [loadedSale, draft, reason]);

  useEffect(() => {
    setError('');
    if (!saleId || saleId === loadedSale?.id) return undefined;
    let current = true;
    salesApi.getSale(saleId)
      .then((found) => current && load(found))
      .catch((problem) => current && setError(problem.message));
    return () => { current = false; };
  }, [saleId]);

  // Going back and opening the same sale again keeps what was filled in.
  function load(next) {
    if (next?.id === loadedSale?.id) return;
    setLoadedSale(next);
    setDraft({});
    setReason('');
    setReceived(false);
  }

  function choose(next) {
    load(next);
    setParams({ sale: next.id });
  }

  const backToSales = () => setParams({});

  function change(id, values) {
    setDraft((current) => ({ ...current, [id]: { ...current[id], ...values } }));
    setReceived(false);
    setError('');
  }

  const items = sale ? draftItems(sale, draft) : [];
  const missing = missingStep(items, reason, received);

  async function send(event) {
    event.preventDefault();
    if (missing || busy) return;
    setBusy(true);
    setError('');
    try {
      const created = await salesApi.createReturn({
        requestId: requestId.current,
        saleId: sale.id,
        reason,
        itemsReceived: received,
        items: items.map(({ id, quantity, condition }) => ({ saleItemId: id, quantity, condition })),
      });
      load(null);
      setParams({}, { replace: true });
      setSent(created);
      onSent();
    } catch (problem) {
      setError(problem.message);
      if (problem.code === 'RETURN_EXCEEDS_SOLD') {
        setLoadedSale(await salesApi.getSale(sale.id).catch(() => sale));
        setDraft({});
      }
    } finally {
      setBusy(false);
    }
  }

  const units = unitsOf(items);
  return (
    <div className={`sales-grid ${units ? 'max-lg:pb-28' : ''}`}>
      <main className="grid min-w-0 gap-5">
        <PageTitle icon="return" title="Returns">Only sales made in this shop. Demo data, nothing is saved to the database.</PageTitle>
        {tabs}
        {error && (
          <p role="alert" className="flex items-center gap-3 rounded-xl border border-error/30 bg-white px-5 py-3.5 text-lg font-semibold text-error">
            <Icon name="alert" />{error}
          </p>
        )}
        {sale
          ? <ReturnItems sale={sale} draft={draft} disabled={busy} onChange={change} onBack={backToSales} />
          : <FindSale onChoose={choose} />}
      </main>

      <ReturnSummary
        items={items}
        started={Boolean(sale)}
        reason={reason}
        received={received}
        missing={missing}
        busy={busy}
        onReason={(text) => { setReason(text); setError(''); }}
        onReceived={setReceived}
        onSubmit={send}
      />

      {units > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-10 border-t border-white/20 bg-midnight px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:hidden">
          <a href="#return-request" className="btn-marigold">Review {units} {units === 1 ? 'item' : 'items'}</a>
        </div>
      )}

      {sent && (
        <Modal label="Return sent" onClose={() => setSent(null)}>
          <div className="p-6 sm:p-8">
            <span className="grid size-16 place-items-center rounded-full bg-marigold"><Icon name="check" className="size-9" /></span>
            <h2 className="mt-4 text-3xl font-extrabold">Return sent to the Owner</h2>
            <p className="mt-2 text-lg">Request {returnNumber(sent.id)} is waiting. Stock has not changed yet.</p>
            <p className="mt-2 text-muted">Keep the items apart from the shelf until the Owner decides.</p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <button type="button" className="btn-outline min-h-14 text-lg" onClick={() => { setSent(null); onShowRequests(); }}>See requests</button>
              <button type="button" autoFocus className="btn-marigold" onClick={() => setSent(null)}>New return</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
