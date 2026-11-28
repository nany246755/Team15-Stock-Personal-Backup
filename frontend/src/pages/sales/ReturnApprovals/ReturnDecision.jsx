import { useState } from 'react';
import Icon from '../../../components/ui/Icon.jsx';
import { useSalesApi } from '../../../hooks/useSalesApi.js';
import { decisionSummary } from './returnApprovals.js';

const MAX_REASON = 300;

// The Owner's decision on one waiting return. The backend checks again that only the Owner decides.
export default function ReturnDecision({ request, onDecided }) {
  const salesApi = useSalesApi();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const { restocked, keptApart } = decisionSummary(request.items);

  async function decide(kind) {
    if (busy) return;
    if (kind === 'reject' && !reason.trim()) return setError('Write why the return is rejected.');
    setBusy(kind);
    setError('');
    try {
      const decided = kind === 'approve'
        ? await salesApi.approveReturn(request.id, reason.trim() || null)
        : await salesApi.rejectReturn(request.id, reason.trim());
      setReason('');
      onDecided(decided);
    } catch (problem) {
      setError(problem.message);
      // Someone may have decided it a moment ago: show the latest list.
      if (problem.code === 'INVALID_STATE') onDecided(null);
    } finally {
      setBusy('');
    }
  }

  return (
    <section aria-label="Your decision" className="grid gap-3 border-t border-line bg-cream px-5 py-4">
      <h3 className="text-lg font-bold">Your decision</h3>
      <p className="text-sm">
        Approving updates stock now: <strong>{restocked}</strong> back on the shelf
        {keptApart > 0 && <>, <strong>{keptApart}</strong> kept apart as damaged</>}.
      </p>
      <label htmlFor={`decision-${request.id}`} className="text-sm font-semibold">Note (needed to reject)</label>
      <textarea id={`decision-${request.id}`} value={reason} maxLength={MAX_REASON} rows={2} disabled={Boolean(busy)}
        onChange={(event) => { setReason(event.target.value); setError(''); }}
        placeholder="For example: checked with the receipt" aria-invalid={Boolean(error)} aria-describedby={`decision-error-${request.id}`}
        className="w-full rounded-xl border-2 border-line bg-white px-3 py-2 focus:border-midnight aria-invalid:border-error" />
      <p id={`decision-error-${request.id}`} role="alert" className="text-sm font-semibold text-error empty:hidden">{error}</p>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={() => decide('reject')} disabled={Boolean(busy)} className="btn-outline min-h-12 text-error">
          <Icon name="close" className="size-5" />{busy === 'reject' ? 'Rejecting…' : 'Reject'}
        </button>
        <button type="button" onClick={() => decide('approve')} disabled={Boolean(busy)} className="btn-marigold min-h-12">
          <Icon name="check" className="size-5" />{busy === 'approve' ? 'Approving…' : 'Approve'}
        </button>
      </div>
    </section>
  );
}
