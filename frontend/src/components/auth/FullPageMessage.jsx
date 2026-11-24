import Icon from '../ui/Icon.jsx';

export default function FullPageMessage({ icon = 'lock', title, busy, children }) {
  return (
    <main aria-busy={busy} className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <span className={`grid size-24 place-items-center rounded-full bg-marigold ${busy ? 'motion-safe:animate-pulse' : ''}`}><Icon name={icon} className="size-12" /></span>
      <h1 className="text-3xl font-extrabold sm:text-4xl" role={busy ? 'status' : undefined}>{title}</h1>
      {children}
    </main>
  );
}
