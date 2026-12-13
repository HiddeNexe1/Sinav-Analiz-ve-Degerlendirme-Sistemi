import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';

const LoginPage = lazy(() => import('./pages/LoginPage').then(m => ({ default: m.LoginPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then(m => ({ default: m.DashboardPage })));
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage').then(m => ({ default: m.AdminDashboardPage })));
const DepartmentHeadPage = lazy(() => import('./pages/DepartmentHeadPage').then(m => ({ default: m.DepartmentHeadPage })));

interface ProtectedRouteProps {
  children: React.ReactNode;
  allowedRoles?: string[];
}

const getDefaultRouteByRole = (role?: string) => {
  if (role === 'Süper Admin') return '/admin';
  if (role === 'Bölüm Başkanı') return '/department-head';
  return '/dashboard';
};

const ProtectedRoute: React.FC<ProtectedRouteProps> = ({ children, allowedRoles }) => {
  const token = localStorage.getItem('authToken');
  const userStr = localStorage.getItem('currentUser');

  if (!token || !userStr) {
    return <Navigate to="/login" replace />;
  }

  try {
    const user = JSON.parse(userStr);
    if (allowedRoles && !allowedRoles.includes(user.role)) {
      return <Navigate to={getDefaultRouteByRole(user.role)} replace />;
    }
    return <>{children}</>;
  } catch {
    localStorage.removeItem('authToken');
    localStorage.removeItem('currentUser');
    return <Navigate to="/login" replace />;
  }
};

const PageLoader: React.FC = () => (
  <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '12px', backgroundColor: '#f8fafc', color: '#0A2342' }}>
    <div className="selcuk-spinner" />
    <span style={{ fontSize: '0.88rem', fontWeight: 600 }}>Portal yükleniyor...</span>
  </div>
);

export function App() {
  return (
    <Router>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={<LoginPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRoles={['Öğretim Üyesi', 'Yardımcı Öğretim Elemanı', 'Bölüm Başkanı', 'Süper Admin']}>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/department-head"
            element={
              <ProtectedRoute allowedRoles={['Bölüm Başkanı']}>
                <DepartmentHeadPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin"
            element={
              <ProtectedRoute allowedRoles={['Süper Admin']}>
                <AdminDashboardPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
    </Router>
  );
}

export default App;