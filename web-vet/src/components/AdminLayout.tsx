import { NavLink, Outlet } from 'react-router-dom';

interface Props {
  onLogout: () => void;
}

export default function AdminLayout({ onLogout }: Props) {
  return (
    <div style={{ display: 'flex', minHeight: '100vh' }}>
      {/* Sidebar */}
      <aside style={{
        width: 240,
        background: '#1f2937',
        color: 'white',
        padding: '24px 0'
      }}>
        <div style={{ padding: '0 24px', marginBottom: 32 }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>PetApp Admin</h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: '#9ca3af' }}>Store Management</p>
        </div>

        <nav>
          <NavItem to="/admin" end icon="📊">Dashboard</NavItem>
          <NavItem to="/admin/stores" icon="🏪">Stores</NavItem>
          <NavItem to="/admin/products" icon="📦">Products</NavItem>
          <NavItem to="/admin/categories" icon="📁">Categories</NavItem>

          <div style={{ margin: '24px 0', borderTop: '1px solid #374151' }} />

          <NavItem to="/" icon="🐕">Vet Dashboard</NavItem>
        </nav>

        <div style={{ position: 'absolute', bottom: 24, left: 0, right: 0, padding: '0 24px' }}>
          <button
            onClick={onLogout}
            style={{
              width: '100%',
              padding: '10px',
              background: '#374151',
              color: '#f9fafb',
              border: 'none',
              borderRadius: 8,
              cursor: 'pointer',
              fontWeight: 500
            }}
          >
            Logout
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main style={{ flex: 1, background: '#f3f4f6', overflow: 'auto' }}>
        <Outlet />
      </main>
    </div>
  );
}

function NavItem({ to, icon, children, end }: { to: string; icon: string; children: React.ReactNode; end?: boolean }) {
  return (
    <NavLink
      to={to}
      end={end}
      style={({ isActive }) => ({
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        padding: '12px 24px',
        color: isActive ? 'white' : '#9ca3af',
        textDecoration: 'none',
        background: isActive ? '#374151' : 'transparent',
        fontWeight: isActive ? 500 : 400,
        borderLeft: isActive ? '3px solid #2D6A4F' : '3px solid transparent'
      })}
    >
      <span>{icon}</span>
      {children}
    </NavLink>
  );
}
