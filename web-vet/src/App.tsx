import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { getToken, clearToken, api } from './api';

// Vet Dashboard
import Login from './features/auth/Login';
import Layout from './components/Layout';
import Pets from './features/pets/Pets';
import PetDetail from './features/pets/PetDetail';
import Conversations from './features/chat/Conversations';
import Chat from './features/chat/Chat';

// Admin Dashboard
import AdminLayout from './components/AdminLayout';
import AdminDashboard from './features/admin/Dashboard';
import StoresList from './features/admin/StoresList';
import StoreDetail from './features/admin/StoreDetail';
import ProductsList from './features/admin/ProductsList';
import Categories from './features/admin/Categories';

type UserRole = 'vet' | 'admin' | 'owner' | 'store_owner' | null;

export default function App() {
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [userRole, setUserRole] = useState<UserRole>(null);

  useEffect(() => {
    const checkAuth = async () => {
      const token = getToken();
      if (!token) {
        setIsAuthenticated(false);
        return;
      }
      try {
        const user = await api.getProfile();
        // Allow vet and admin roles
        if (user.role === 'vet' || user.role === 'admin') {
          setIsAuthenticated(true);
          setUserRole(user.role as UserRole);
        } else {
          clearToken();
          setIsAuthenticated(false);
        }
      } catch {
        clearToken();
        setIsAuthenticated(false);
      }
    };
    checkAuth();
  }, []);

  const handleLogout = () => {
    clearToken();
    setIsAuthenticated(false);
    setUserRole(null);
  };

  if (isAuthenticated === null) {
    return <div style={{ padding: 40, textAlign: 'center' }}>Loading...</div>;
  }

  return (
    <BrowserRouter>
      <Routes>
        {/* Login */}
        <Route
          path="/login"
          element={
            isAuthenticated ? (
              <Navigate to={userRole === 'admin' ? '/admin' : '/'} />
            ) : (
              <Login onLogin={(role) => {
                setIsAuthenticated(true);
                setUserRole(role as UserRole);
              }} />
            )
          }
        />

        {/* Admin Dashboard */}
        <Route
          path="/admin"
          element={
            isAuthenticated && (userRole === 'admin' || userRole === 'vet') ? (
              <AdminLayout onLogout={handleLogout} />
            ) : (
              <Navigate to="/login" />
            )
          }
        >
          <Route index element={<AdminDashboard />} />
          <Route path="stores" element={<StoresList />} />
          <Route path="stores/:id" element={<StoreDetail />} />
          <Route path="products" element={<ProductsList />} />
          <Route path="categories" element={<Categories />} />
        </Route>

        {/* Vet Dashboard */}
        <Route
          path="/"
          element={
            isAuthenticated ? (
              <Layout onLogout={handleLogout} />
            ) : (
              <Navigate to="/login" />
            )
          }
        >
          <Route index element={<Pets />} />
          <Route path="pets/:id" element={<PetDetail />} />
          <Route path="conversations" element={<Conversations />} />
          <Route path="chat/:petId" element={<Chat />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
