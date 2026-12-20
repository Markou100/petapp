import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { getToken, clearToken, api } from './api';

import Login from './features/auth/Login';
import Layout from './components/Layout';
import MyShops from './features/shops/MyShops';
import ShopPage from './features/shops/ShopPage';
import AdminShops from './features/admin/AdminShops';
import AdminPlaces from './features/admin/AdminPlaces';
import AdminReports from './features/admin/AdminReports';

// The dashboard for people who keep a shop, and for admins who approve shops.
// What each person may do is decided by the server; the role here only chooses what is shown.
export default function App() {
  const [role, setRole] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    if (!getToken()) {
      setRole(null);
      return;
    }
    api.getProfile().then((user) => setRole(user.role)).catch(() => {
      clearToken();
      setRole(null);
    });
  }, []);

  const logout = () => {
    clearToken();
    setRole(null);
  };

  if (role === undefined) return <div style={{ padding: 40, textAlign: 'center' }}>Φόρτωση…</div>;
  const signedIn = role !== null;
  const isAdmin = role === 'admin';

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={signedIn ? <Navigate to="/shops" /> : <Login onLogin={setRole} />} />
        <Route element={signedIn ? <Layout isAdmin={isAdmin} onLogout={logout} /> : <Navigate to="/login" />}>
          <Route path="/shops" element={<MyShops />} />
          <Route path="/shops/:id" element={<ShopPage />} />
          <Route path="/admin/shops" element={isAdmin ? <AdminShops /> : <Navigate to="/shops" />} />
          <Route path="/admin/places" element={isAdmin ? <AdminPlaces /> : <Navigate to="/shops" />} />
          <Route path="/admin/reports" element={isAdmin ? <AdminReports /> : <Navigate to="/shops" />} />
        </Route>
        <Route path="*" element={<Navigate to={isAdmin ? '/admin/shops' : '/shops'} />} />
      </Routes>
    </BrowserRouter>
  );
}
