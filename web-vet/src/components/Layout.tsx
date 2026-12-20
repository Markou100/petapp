import { NavLink, Outlet } from 'react-router-dom';

export default function Layout({ isAdmin, onLogout }: { isAdmin: boolean; onLogout: () => void }) {
  const link = ({ isActive }: { isActive: boolean }) => ({
    display: 'block',
    padding: '10px 24px',
    color: isActive ? 'white' : '#d1d5db',
    background: isActive ? '#2D6A4F' : 'transparent',
    textDecoration: 'none',
    fontWeight: 500,
  });
  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      <aside style={{ width: 220, background: '#1f2937', color: 'white', padding: '24px 0', display: 'flex', flexDirection: 'column' }}>
        <h1 style={{ margin: '0 24px 24px', fontSize: 20 }}>🐾 PetApp</h1>
        <nav style={{ flex: 1 }}>
          <NavLink to="/shops" style={link}>Τα καταστήματά μου</NavLink>
          {isAdmin && <NavLink to="/admin/shops" style={link}>Εγκρίσεις</NavLink>}
          {isAdmin && <NavLink to="/admin/places" style={link}>Χώροι</NavLink>}
          {isAdmin && <NavLink to="/admin/reports" style={link}>Αναφορές</NavLink>}
        </nav>
        <button onClick={onLogout} style={{ margin: '0 24px', padding: 10, background: '#374151', color: 'white', border: 'none', borderRadius: 8, cursor: 'pointer' }}>
          Αποσύνδεση
        </button>
      </aside>
      <main style={{ flex: 1, background: '#f3f4f6', padding: 24, overflow: 'auto' }}>
        <div style={{ maxWidth: 900 }}>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
