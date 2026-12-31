import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from './auth/AuthContext.jsx';
import Layout from './components/Layout.jsx';
import { ErrorBox, Spinner } from './components/ui.jsx';
import AdminAuditPage from './pages/AdminAuditPage.jsx';
import AdminDashboardPage from './pages/AdminDashboardPage.jsx';
import AdminSettingsPage from './pages/AdminSettingsPage.jsx';
import AdminUsersPage from './pages/AdminUsersPage.jsx';
import LoginPage from './pages/LoginPage.jsx';
import MyTasksPage from './pages/MyTasksPage.jsx';
import ProfilePage from './pages/ProfilePage.jsx';
import ProjectPage from './pages/ProjectPage.jsx';
import ProjectsPage from './pages/ProjectsPage.jsx';
import RegisterPage from './pages/RegisterPage.jsx';
import { useI18n } from './i18n/index.jsx';

function RequireAuth() {
  const { user, loading, startError, retryStart } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner />;
  if (startError) return <div className="page"><ErrorBox error={startError} onRetry={retryStart} /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return <Layout><Outlet /></Layout>;
}

function RequireAdmin({ children }) {
  const { user } = useAuth();
  return user?.globalRole === 'ADMIN' ? children : <Navigate to="/" replace />;
}

function GuestOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  return user ? <Navigate to="/" replace /> : children;
}

function NotFound() {
  const { t } = useI18n();
  return <div className="page"><h1>404</h1><p>{t('common.notFound')}</p></div>;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
      <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
      <Route element={<RequireAuth />}>
        <Route path="/" element={<ProjectsPage />} />
        <Route path="/my-tasks" element={<MyTasksPage />} />
        <Route path="/projects/:projectId" element={<ProjectPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/admin" element={<RequireAdmin><AdminDashboardPage /></RequireAdmin>} />
        <Route path="/admin/users" element={<RequireAdmin><AdminUsersPage /></RequireAdmin>} />
        <Route path="/admin/audit" element={<RequireAdmin><AdminAuditPage /></RequireAdmin>} />
        <Route path="/admin/settings" element={<RequireAdmin><AdminSettingsPage /></RequireAdmin>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
