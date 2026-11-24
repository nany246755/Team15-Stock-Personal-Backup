import { Link } from 'react-router-dom';
import Icon from '../../ui/Icon.jsx';

const OTHERS = [
  { to: '/sales/history', icon: 'history', title: 'Sales history', text: 'Sales made in your shop' },
  { to: '/sales/returns', icon: 'return', title: 'Process return', text: 'Find a sale and return items' },
  { to: '/sales/availability', icon: 'search', title: 'Check product availability', text: 'Stock in your shop, by name, SKU or barcode' },
];

// Links only: each one opens its page, nothing is sold or changed from here.
export default function CashierQuickActions() {
  return (
    <nav aria-label="Quick actions" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[1.35fr_1fr_1fr_1fr]">
      <Link to="/sales/checkout" className="btn-marigold min-h-24 justify-start sm:min-h-28 gap-4 rounded-2xl px-6 text-left shadow-[0_18px_40px_-24px_rgb(252_163_17_/_0.9)] sm:col-span-2 xl:col-span-1">
        <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-midnight text-marigold"><Icon name="cart" className="size-7" /></span>
        <span className="min-w-0">
          <span className="block text-2xl font-extrabold">New sale</span>
          <span className="block text-base font-semibold text-midnight/75">Open the checkout</span>
        </span>
        <Icon name="next" className="ml-auto size-7" />
      </Link>
      {OTHERS.map(({ to, icon, title, text }) => (
        <Link key={to} to={to} className="press card group flex min-h-20 items-center gap-4 p-4 sm:min-h-28 sm:p-5 hover:border-midnight">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-counter group-hover:bg-marigold-wash"><Icon name={icon} /></span>
          <span className="min-w-0">
            <span className="block text-lg leading-snug font-bold">{title}</span>
            <span className="block text-sm text-muted">{text}</span>
          </span>
        </Link>
      ))}
    </nav>
  );
}
