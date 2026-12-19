import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';

interface Stats {
  totalStores: number;
  pendingStores: number;
  totalProducts: number;
  discountedProducts: number;
}

export default function Dashboard() {
  const [stats, setStats] = useState<Stats>({
    totalStores: 0,
    pendingStores: 0,
    totalProducts: 0,
    discountedProducts: 0
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadStats();
  }, []);

  const loadStats = async () => {
    try {
      const [stores, pending, products, discounted] = await Promise.all([
        api.getAllStores(),
        api.getPendingStores(),
        api.getProducts(),
        api.getProducts({ has_discount: 'true' })
      ]);
      setStats({
        totalStores: stores.length,
        pendingStores: pending.length,
        totalProducts: products.length,
        discountedProducts: discounted.length
      });
    } catch (error) {
      console.error('Failed to load stats:', error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <div style={{ padding: 40, textAlign: 'center' }}>Loading...</div>;
  }

  return (
    <div style={{ padding: 24 }}>
      <h1 style={{ margin: '0 0 24px', fontSize: 28, fontWeight: 600 }}>Admin Dashboard</h1>

      {/* Stats cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, marginBottom: 32 }}>
        <StatCard
          title="Total Stores"
          value={stats.totalStores}
          icon="🏪"
          color="#2D6A4F"
          link="/admin/stores"
        />
        <StatCard
          title="Pending Approval"
          value={stats.pendingStores}
          icon="⏳"
          color="#f59e0b"
          link="/admin/stores?filter=pending"
          highlight={stats.pendingStores > 0}
        />
        <StatCard
          title="Total Products"
          value={stats.totalProducts}
          icon="📦"
          color="#3b82f6"
          link="/admin/products"
        />
        <StatCard
          title="On Sale"
          value={stats.discountedProducts}
          icon="🏷️"
          color="#ef4444"
          link="/admin/products?has_discount=true"
        />
      </div>

      {/* Quick actions */}
      <div style={{ background: 'white', borderRadius: 12, padding: 24, boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}>
        <h2 style={{ margin: '0 0 16px', fontSize: 18, fontWeight: 600 }}>Quick Actions</h2>
        <div style={{ display: 'flex', gap: 12 }}>
          <Link to="/admin/stores" style={actionButtonStyle}>
            Review Pending Stores
          </Link>
          <Link to="/admin/products" style={actionButtonStyle}>
            View All Products
          </Link>
          <Link to="/admin/categories" style={actionButtonStyle}>
            Manage Categories
          </Link>
        </div>
      </div>

      {/* Pending stores alert */}
      {stats.pendingStores > 0 && (
        <div style={{
          marginTop: 24,
          background: '#fef3c7',
          border: '1px solid #f59e0b',
          borderRadius: 12,
          padding: 20,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, color: '#92400e' }}>
              {stats.pendingStores} store{stats.pendingStores > 1 ? 's' : ''} waiting for approval
            </h3>
            <p style={{ margin: '4px 0 0', color: '#b45309', fontSize: 14 }}>
              Review and approve store applications to let them start selling
            </p>
          </div>
          <Link
            to="/admin/stores"
            style={{
              padding: '10px 20px',
              background: '#f59e0b',
              color: 'white',
              borderRadius: 8,
              textDecoration: 'none',
              fontWeight: 500
            }}
          >
            Review Now
          </Link>
        </div>
      )}
    </div>
  );
}

function StatCard({
  title,
  value,
  icon,
  color,
  link,
  highlight
}: {
  title: string;
  value: number;
  icon: string;
  color: string;
  link: string;
  highlight?: boolean;
}) {
  return (
    <Link
      to={link}
      style={{
        background: highlight ? color : 'white',
        borderRadius: 12,
        padding: 20,
        textDecoration: 'none',
        boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
        transition: 'transform 0.2s'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <span style={{ fontSize: 24 }}>{icon}</span>
        <span style={{ color: highlight ? 'white' : '#6b7280', fontSize: 14 }}>{title}</span>
      </div>
      <div style={{
        fontSize: 32,
        fontWeight: 700,
        color: highlight ? 'white' : color
      }}>
        {value}
      </div>
    </Link>
  );
}

const actionButtonStyle: React.CSSProperties = {
  padding: '12px 20px',
  background: '#f3f4f6',
  color: '#374151',
  borderRadius: 8,
  textDecoration: 'none',
  fontWeight: 500
};
