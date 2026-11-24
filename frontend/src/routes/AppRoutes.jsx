import { Navigate, Route, Routes } from 'react-router-dom';
import NoAccess from '../components/auth/NoAccess.jsx';
import ProtectedRoute from '../components/auth/ProtectedRoute.jsx';
import { useAuth } from '../hooks/useAuth.js';
import LoginPage from '../pages/auth/Login/LoginPage.jsx';
import CashierDashboard from '../pages/dashboards/CashierDashboard/CashierDashboard.jsx';
import CheckoutPOS from '../pages/sales/CheckoutPOS/CheckoutPOS.jsx';
import ProductAvailability from '../pages/sales/ProductAvailability/ProductAvailability.jsx';
import ProfitAnalyticsReports from '../pages/sales/ProfitAnalyticsReports/ProfitAnalyticsReports.jsx';
import ReturnsManagement from '../pages/sales/ReturnsManagement/ReturnsManagement.jsx';
import SalesHistory from '../pages/sales/SalesHistory/SalesHistory.jsx';
import SalesLayout from '../pages/sales/shared/SalesLayout.jsx';
import { homeFor } from './roleHome.js';

function StartPage() {
  const { status, user } = useAuth();
  return <Navigate to={status === 'signedIn' ? homeFor(user.role) : '/login'} replace />;
}

export default function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedRoute><SalesLayout /></ProtectedRoute>}>
        <Route element={<ProtectedRoute roles={['CASHIER']} />}>
          <Route path="/dashboard" element={<CashierDashboard />} />
          <Route path="/sales/availability" element={<ProductAvailability />} />
          <Route path="/sales/checkout" element={<CheckoutPOS />} />
          <Route path="/sales/history" element={<SalesHistory />} />
          <Route path="/sales/returns" element={<ReturnsManagement />} />
        </Route>
        <Route element={<ProtectedRoute roles={['OWNER']} />}>
          <Route path="/sales/reports" element={<ProfitAnalyticsReports />} />
        </Route>
        <Route path="/no-access" element={<NoAccess />} />
      </Route>
      <Route path="*" element={<StartPage />} />
    </Routes>
  );
}
