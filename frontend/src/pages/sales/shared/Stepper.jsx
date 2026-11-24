import Icon from '../../../components/ui/Icon.jsx';

const button = 'press grid size-11 place-items-center rounded-lg not-disabled:hover:bg-counter disabled:opacity-30';

export default function Stepper({ name, value, min = 1, max, disabled, onChange }) {
  return (
    <span className="inline-flex items-center rounded-xl border border-line bg-white">
      <button type="button" className={button} disabled={disabled || value <= min}
        aria-label={`One less ${name}`} onClick={() => onChange(value - 1)}><Icon name="minus" className="size-5" /></button>
      <span className="w-8 text-center text-lg font-bold tabular-nums">{value}</span>
      <button type="button" className={button} disabled={disabled || value >= max}
        aria-label={`One more ${name}`} onClick={() => onChange(value + 1)}><Icon name="plus" className="size-5" /></button>
    </span>
  );
}
