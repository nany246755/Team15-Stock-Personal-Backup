import { useEffect, useRef, useState } from 'react';
import Icon from '../../ui/Icon.jsx';
import { clockTime, holdReference, HOLD_MINUTES, timeLeft } from '../../../pages/dashboards/CashierDashboard/cashierDashboard.js';

// The countdown is only for the eye. The backend releases a hold when it ends, and checkout refuses it after that.
export default function ActiveReservations({ reservations, timezone, onExpired }) {
  const [now, setNow] = useState(() => Date.now());
  const reported = useRef(new Set());

  useEffect(() => {
    if (reservations.length === 0) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [reservations.length]);

  const running = reservations.filter((hold) => timeLeft(hold.expiresAt, now).ms > 0);
  const ended = reservations.length - running.length;
  useEffect(() => {
    const fresh = reservations.filter((hold) => timeLeft(hold.expiresAt, now).ms === 0 && !reported.current.has(hold.id));
    if (fresh.length === 0) return;
    for (const hold of fresh) reported.current.add(hold.id);
    onExpired();
  }, [ended, reservations, now, onExpired]);

  return (
    <section aria-labelledby="holds-title" className="card">
      <div className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 id="holds-title" className="flex items-center gap-3 text-xl font-bold"><Icon name="clock" />Active reservations</h2>
        <span className="rounded-full bg-counter px-3 py-1 text-sm font-semibold">{HOLD_MINUTES} min hold</span>
      </div>
      {running.length === 0 ? (
        <p className="flex items-center gap-3 px-5 py-8 text-muted"><Icon name="check" className="size-5 text-stock" />No active reservations.</p>
      ) : (
        <ul className="divide-y divide-line">
          {running.map((hold) => {
            const left = timeLeft(hold.expiresAt, now);
            return (
              <li key={hold.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4">
                <div className="min-w-0 flex-1">
                  <p className="font-bold tabular-nums">{holdReference(hold.id)} <span className="font-normal text-muted">· {hold.itemCount} {hold.itemCount === 1 ? 'item' : 'items'}</span></p>
                  <p className="text-sm text-muted">Started {clockTime(hold.createdAt, timezone)} · ends {clockTime(hold.expiresAt, timezone)}</p>
                </div>
                <p className={`rounded-xl px-3 py-1.5 text-lg font-extrabold tabular-nums ${left.urgent ? 'bg-error/10 text-error' : 'bg-marigold-wash'}`}>
                  <span className="sr-only">Time left </span>{left.label}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
