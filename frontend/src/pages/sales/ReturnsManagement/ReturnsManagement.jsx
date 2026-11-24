import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import NewReturn from './NewReturn.jsx';
import ReturnRequests from './ReturnRequests.jsx';

export default function ReturnsManagement() {
  const [view, setView] = useState('new');
  const [version, setVersion] = useState(0);
  const navigate = useNavigate();
  const { pathname, search, key, hash } = useLocation();

  // A link to this page, from the top bar or a receipt, always lands on the return itself.
  useEffect(() => {
    if (!hash) setView('new');
  }, [key]);

  function show(next) {
    if (next === 'new' && view === 'new' && search) navigate(pathname);
    setView(next);
  }

  const tabs = (
    <div role="group" aria-label="Returns" className="grid grid-cols-2 gap-2 rounded-2xl border border-line bg-white p-2">
      {[['new', 'New return'], ['requests', 'Return requests']].map(([value, label]) => (
        <button key={value} type="button" aria-pressed={view === value} onClick={() => show(value)}
          className={`press min-h-12 rounded-xl px-3 text-lg font-bold ${view === value ? 'bg-marigold' : 'hover:bg-counter'}`}>
          {label}
        </button>
      ))}
    </div>
  );

  // Both stay mounted so a half-finished return is not lost when looking at requests.
  return (
    <>
      <div hidden={view !== 'new'}>
        <NewReturn tabs={tabs} onSent={() => setVersion((count) => count + 1)} onShowRequests={() => setView('requests')} />
      </div>
      <div hidden={view !== 'requests'}>
        <ReturnRequests tabs={tabs} version={version} />
      </div>
    </>
  );
}
