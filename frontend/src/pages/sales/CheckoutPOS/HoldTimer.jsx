import { useEffect, useState } from 'react';

const HOLD_SECONDS = 600;

export default function HoldTimer({ expiresAt, paused, onExpire }) {
  const [now, setNow] = useState(() => Date.now());
  const seconds = Math.max(0, Math.ceil((Date.parse(expiresAt) - now) / 1000));

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  // While a checkout is being sent, the server decides whether the hold was still valid.
  useEffect(() => {
    if (seconds === 0 && !paused) onExpire();
  }, [seconds, paused]);

  const urgent = seconds <= 60;
  return (
    <div role="timer" className="mt-5">
      <p className={`flex justify-between font-semibold ${urgent ? 'text-error-light' : 'text-white'}`}>
        <span>{urgent ? 'Hold ends soon' : 'Items held for this customer'}</span>
        <span className="tabular-nums">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')} left</span>
      </p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/20">
        <div
          className={`h-full origin-left transition-transform duration-1000 ease-linear motion-reduce:transition-none ${urgent ? 'bg-error-light' : 'bg-marigold'}`}
          style={{ transform: `scaleX(${Math.min(1, seconds / HOLD_SECONDS)})` }}
        />
      </div>
    </div>
  );
}
