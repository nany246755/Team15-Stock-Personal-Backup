import { Link } from 'react-router-dom';
import { useAuth } from '../../hooks/useAuth.js';
import { homeFor } from '../../routes/roleHome.js';
import FullPageMessage from './FullPageMessage.jsx';

const ROLE_NAMES = { OWNER: 'Owner', PRODUCT_MANAGER: 'Product Manager', CASHIER: 'Cashier' };

export default function NoAccess() {
  const { user, signOut } = useAuth();
  const home = homeFor(user.role);
  const text = !user.role
    ? 'Your account has no role yet. Ask the Owner to give you one.'
    : home === '/no-access'
      ? `The ${ROLE_NAMES[user.role]} pages are not ready yet.`
      : `As ${ROLE_NAMES[user.role]}, you cannot open this page.`;
  return (
    <FullPageMessage title="No access to this page">
      <p className="text-lg text-muted">{text}</p>
      <div className="mt-2 flex flex-wrap justify-center gap-3">
        {home !== '/no-access' && <Link to={home} className="btn-marigold">Go to my start page</Link>}
        <button type="button" className="btn-outline min-h-14 px-6 text-lg" onClick={signOut}>Sign out</button>
      </div>
    </FullPageMessage>
  );
}
