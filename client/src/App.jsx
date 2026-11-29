import { useState, useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import AdminLayout from './components/AdminLayout.jsx';
import PwaNotificationBanner from './components/PwaNotificationBanner.jsx';
import { registerServiceWorker } from './utils/serviceWorker.js';
import AnalyticsDashboardPage from './pages/AnalyticsDashboardPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import LeadManagementPage from './pages/LeadManagementPage.jsx';
import LeadCreatePage from './pages/LeadCreatePage.jsx';
import LeadDetailsPage from './pages/LeadDetailsPage.jsx';
import LeadImportPage from './pages/LeadImportPage.jsx';
import SalespersonWorkspacePage from './pages/SalespersonWorkspacePage.jsx';
import StaffManagementPage from './pages/StaffManagementPage.jsx';
import AdminSalesReportPage from './pages/AdminSalesReportPage.jsx';
import { useAuth } from './context/AuthContext.jsx';

function ForbiddenPage() { return <main className="grid min-h-screen place-items-center text-slate-700">You do not have access to this page.</main>; }

export default function App() {
  const { user } = useAuth();
  const [updateRegistration, setUpdateRegistration] = useState(null);

  useEffect(() => {
    registerServiceWorker({
      onUpdateAvailable: (reg) => setUpdateRegistration(reg),
    });
  }, []);

  return (
    <>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route element={<ProtectedRoute />}>
          {/* Salesperson Workspace (Dedicated mobile-first interface) */}
          <Route path="/workspace" element={<ProtectedRoute roles={['salesperson']} />}>
            <Route index element={<SalespersonWorkspacePage />} />
          </Route>

          {/* Admin / Founder Management Layout (Persistent Sidebar + Back navigation) */}
          <Route element={<AdminLayout />}>
            <Route path="/dashboard" element={user?.role === 'salesperson' ? <Navigate to="/workspace" replace /> : <AnalyticsDashboardPage />} />
            <Route path="/leads" element={<LeadManagementPage />} />
            <Route path="/imports/leads" element={<ProtectedRoute roles={['admin']} />}>
              <Route index element={<LeadImportPage />} />
            </Route>
            <Route path="/leads/new" element={<ProtectedRoute roles={['admin']} />}>
              <Route index element={<LeadCreatePage />} />
            </Route>
            <Route path="/staff" element={<ProtectedRoute roles={['admin']} />}>
              <Route index element={<StaffManagementPage />} />
            </Route>
            <Route path="/reports/sales" element={<ProtectedRoute roles={['admin']} />}>
              <Route index element={<AdminSalesReportPage />} />
            </Route>
            <Route path="/leads/:id" element={<LeadDetailsPage />} />
          </Route>
        </Route>
        <Route path="/forbidden" element={<ForbiddenPage />} />
        <Route path="*" element={<Navigate to={user ? (user.role === 'salesperson' ? '/workspace' : '/dashboard') : '/login'} replace />} />
      </Routes>
      <PwaNotificationBanner updateRegistration={updateRegistration} />
    </>
  );
}
