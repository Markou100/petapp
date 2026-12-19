import { Outlet, Link } from 'react-router-dom';

interface LayoutProps {
  onLogout: () => void;
}

export default function Layout({ onLogout }: LayoutProps) {
  return (
    <div>
      <nav className="nav">
        <h1>PetApp Vet Dashboard</h1>
        <div className="nav-links">
          <Link to="/">Pets</Link>
          <Link to="/conversations">Messages</Link>
          <button onClick={onLogout} className="btn btn-secondary" style={{ marginLeft: 10 }}>
            Logout
          </button>
        </div>
      </nav>
      <div className="container">
        <Outlet />
      </div>
    </div>
  );
}
