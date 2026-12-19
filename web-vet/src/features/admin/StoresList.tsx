import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api';

interface Store {
  id: string;
  name: string;
  email: string;
  city: string;
  postal_code: string;
  status: string;
  created_at: string;
  owner_name?: string;
  owner_email?: string;
}

export default function StoresList() {
  const [stores, setStores] = useState<Store[]>([]);
  const [pendingStores, setPendingStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'pending' | 'approved'>('all');
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  useEffect(() => {
    loadStores();
  }, []);

  const loadStores = async () => {
    try {
      const [allStores, pending] = await Promise.all([
        api.getAllStores(),
        api.getPendingStores()
      ]);
      setStores(allStores);
      setPendingStores(pending);
    } catch (error) {
      console.error('Failed to load stores:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleApprove = async (id: string) => {
    setActionLoading(id);
    try {
      await api.updateStoreStatus(id, 'approved');
      loadStores();
    } catch (error) {
      console.error('Failed to approve store:', error);
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async (id: string) => {
    const reason = prompt('Reason for rejection (optional):');
    setActionLoading(id);
    try {
      await api.updateStoreStatus(id, 'rejected', reason || undefined);
      loadStores();
    } catch (error) {
      console.error('Failed to reject store:', error);
    } finally {
      setActionLoading(null);
    }
  };

  const filteredStores = filter === 'pending'
    ? pendingStores
    : filter === 'approved'
    ? stores.filter(s => s.status === 'approved')
    : stores;

  if (loading) {
    return <div style={{ padding: 40, textAlign: 'center' }}>Loading stores...</div>;
  }

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>Stores Management</h1>
        {pendingStores.length > 0 && (
          <span style={{
            background: '#ef4444',
            color: 'white',
            padding: '4px 12px',
            borderRadius: 16,
            fontSize: 14
          }}>
            {pendingStores.length} pending approval
          </span>
        )}
      </div>

      {/* Filter tabs */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 24 }}>
        {(['all', 'pending', 'approved'] as const).map(f => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            style={{
              padding: '8px 16px',
              border: 'none',
              borderRadius: 8,
              background: filter === f ? '#2D6A4F' : '#f3f4f6',
              color: filter === f ? 'white' : '#374151',
              cursor: 'pointer',
              fontWeight: 500,
              textTransform: 'capitalize'
            }}
          >
            {f} {f === 'pending' && pendingStores.length > 0 && `(${pendingStores.length})`}
          </button>
        ))}
      </div>

      {/* Stores list */}
      {filteredStores.length === 0 ? (
        <div style={{
          padding: 40,
          textAlign: 'center',
          background: '#f9fafb',
          borderRadius: 12
        }}>
          No stores found
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {filteredStores.map(store => (
            <div
              key={store.id}
              style={{
                background: 'white',
                borderRadius: 12,
                padding: 20,
                boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center'
              }}
            >
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{store.name}</h3>
                  <span style={{
                    padding: '2px 8px',
                    borderRadius: 4,
                    fontSize: 12,
                    fontWeight: 500,
                    background: store.status === 'approved' ? '#d1fae5' :
                               store.status === 'pending' ? '#fef3c7' : '#fee2e2',
                    color: store.status === 'approved' ? '#065f46' :
                           store.status === 'pending' ? '#92400e' : '#991b1b'
                  }}>
                    {store.status}
                  </span>
                </div>
                <div style={{ color: '#6b7280', fontSize: 14 }}>
                  <p style={{ margin: '4px 0' }}>{store.email}</p>
                  <p style={{ margin: '4px 0' }}>{store.city} - {store.postal_code}</p>
                  {store.owner_name && (
                    <p style={{ margin: '4px 0' }}>Owner: {store.owner_name} ({store.owner_email})</p>
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8 }}>
                {store.status === 'pending' && (
                  <>
                    <button
                      onClick={() => handleApprove(store.id)}
                      disabled={actionLoading === store.id}
                      style={{
                        padding: '8px 16px',
                        background: '#10b981',
                        color: 'white',
                        border: 'none',
                        borderRadius: 6,
                        cursor: actionLoading === store.id ? 'wait' : 'pointer',
                        fontWeight: 500
                      }}
                    >
                      Approve
                    </button>
                    <button
                      onClick={() => handleReject(store.id)}
                      disabled={actionLoading === store.id}
                      style={{
                        padding: '8px 16px',
                        background: '#ef4444',
                        color: 'white',
                        border: 'none',
                        borderRadius: 6,
                        cursor: actionLoading === store.id ? 'wait' : 'pointer',
                        fontWeight: 500
                      }}
                    >
                      Reject
                    </button>
                  </>
                )}
                <Link
                  to={`/admin/stores/${store.id}`}
                  style={{
                    padding: '8px 16px',
                    background: '#f3f4f6',
                    color: '#374151',
                    border: 'none',
                    borderRadius: 6,
                    textDecoration: 'none',
                    fontWeight: 500
                  }}
                >
                  View Details
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
