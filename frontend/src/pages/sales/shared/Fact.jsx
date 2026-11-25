import Icon from '../../../components/ui/Icon.jsx';

export default function Fact({ icon, label, children }) {
  return (
    <div className="flex items-center gap-3">
      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-counter"><Icon name={icon} className="size-5" /></span>
      <div className="min-w-0">
        <dt className="text-sm text-muted">{label}</dt>
        <dd className="font-semibold break-words">{children}</dd>
      </div>
    </div>
  );
}
