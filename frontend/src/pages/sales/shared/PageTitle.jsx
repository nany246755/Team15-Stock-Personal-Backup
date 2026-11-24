import Icon from '../../../components/ui/Icon.jsx';

export default function PageTitle({ icon, title, children }) {
  return (
    <div className="flex items-center gap-4">
      <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-marigold"><Icon name={icon} className="size-9" /></span>
      <div>
        <h1 className="text-4xl leading-tight font-extrabold">{title}</h1>
        <p className="text-muted">{children}</p>
      </div>
    </div>
  );
}
