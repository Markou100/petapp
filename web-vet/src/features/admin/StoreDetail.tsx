import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../../api';

interface Store {
  id: string;
  name: string;
  description: string;
  email: string;
  phone: string;
  website: string;
  address: string;
  city: string;
  postal_code: string;
  status: string;
}

interface Product {
  id: string;
  name: string;
  brand: string;
  price: number;
  original_price: number;
  is_active: boolean;
  category_name: string;
}

interface Integration {
  id: string;
  integration_type: string;
  name: string;
  is_active: boolean;
  last_sync_at: string;
  last_sync_status: string;
}

export default function StoreDetail() {
  const { id } = useParams<{ id: string }>();
  const [store, setStore] = useState<Store | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'info' | 'products' | 'integrations'>('info');
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [showAddIntegration, setShowAddIntegration] = useState(false);

  useEffect(() => {
    if (id) {
      loadStore();
    }
  }, [id]);

  const loadStore = async () => {
    try {
      const [storeData, productsData, integrationsData] = await Promise.all([
        api.getStore(id!),
        api.getProducts({ store_id: id }),
        api.getStoreIntegrations(id!)
      ]);
      setStore(storeData);
      setProducts(productsData);
      setIntegrations(integrationsData);
    } catch (error) {
      console.error('Failed to load store:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAddProduct = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);

    try {
      await api.createProduct({
        store_id: id!,
        name: formData.get('name') as string,
        brand: formData.get('brand') as string,
        price: parseFloat(formData.get('price') as string),
        original_price: formData.get('original_price')
          ? parseFloat(formData.get('original_price') as string)
          : undefined,
        description: formData.get('description') as string
      });
      setShowAddProduct(false);
      loadStore();
    } catch (error) {
      console.error('Failed to add product:', error);
    }
  };

  const handleAddIntegration = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);

    try {
      await api.createIntegration({
        store_id: id!,
        integration_type: formData.get('type') as string,
        name: formData.get('name') as string,
        api_url: formData.get('api_url') as string,
        api_key: formData.get('api_key') as string
      });
      setShowAddIntegration(false);
      loadStore();
    } catch (error) {
      console.error('Failed to add integration:', error);
    }
  };

  const handleSync = async (integrationId: string) => {
    try {
      await api.triggerSync(integrationId);
      alert('Sync started!');
    } catch (error) {
      console.error('Failed to trigger sync:', error);
    }
  };

  if (loading) {
    return <div style={{ padding: 40, textAlign: 'center' }}>Loading...</div>;
  }

  if (!store) {
    return <div style={{ padding: 40, textAlign: 'center' }}>Store not found</div>;
  }

  return (
    <div style={{ padding: 24 }}>
      {/* Header */}
      <div style={{ marginBottom: 24 }}>
        <Link to="/admin/stores" style={{ color: '#2D6A4F', textDecoration: 'none', marginBottom: 8, display: 'block' }}>
          &larr; Back to Stores
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 600 }}>{store.name}</h1>
          <span style={{
            padding: '4px 12px',
            borderRadius: 6,
            fontSize: 14,
            fontWeight: 500,
            background: store.status === 'approved' ? '#d1fae5' : '#fef3c7',
            color: store.status === 'approved' ? '#065f46' : '#92400e'
          }}>
            {store.status}
          </span>
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, marginBottom: 24, borderBottom: '1px solid #e5e7eb' }}>
        {(['info', 'products', 'integrations'] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: '12px 24px',
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              fontWeight: 500,
              color: activeTab === tab ? '#2D6A4F' : '#6b7280',
              borderBottom: activeTab === tab ? '2px solid #2D6A4F' : '2px solid transparent',
              textTransform: 'capitalize',
              marginBottom: -1
            }}
          >
            {tab} {tab === 'products' && `(${products.length})`}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'info' && (
        <div style={{ background: 'white', borderRadius: 12, padding: 24, boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}>
          <h3 style={{ marginTop: 0, marginBottom: 16 }}>Store Information</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            <div>
              <label style={{ color: '#6b7280', fontSize: 14 }}>Email</label>
              <p style={{ margin: '4px 0 16px', fontWeight: 500 }}>{store.email}</p>
            </div>
            <div>
              <label style={{ color: '#6b7280', fontSize: 14 }}>Phone</label>
              <p style={{ margin: '4px 0 16px', fontWeight: 500 }}>{store.phone || '-'}</p>
            </div>
            <div>
              <label style={{ color: '#6b7280', fontSize: 14 }}>Website</label>
              <p style={{ margin: '4px 0 16px', fontWeight: 500 }}>{store.website || '-'}</p>
            </div>
            <div>
              <label style={{ color: '#6b7280', fontSize: 14 }}>Address</label>
              <p style={{ margin: '4px 0 16px', fontWeight: 500 }}>{store.address}</p>
            </div>
            <div>
              <label style={{ color: '#6b7280', fontSize: 14 }}>City</label>
              <p style={{ margin: '4px 0 16px', fontWeight: 500 }}>{store.city}</p>
            </div>
            <div>
              <label style={{ color: '#6b7280', fontSize: 14 }}>Postal Code</label>
              <p style={{ margin: '4px 0 16px', fontWeight: 500 }}>{store.postal_code}</p>
            </div>
          </div>
          {store.description && (
            <div>
              <label style={{ color: '#6b7280', fontSize: 14 }}>Description</label>
              <p style={{ margin: '4px 0', fontWeight: 500 }}>{store.description}</p>
            </div>
          )}
        </div>
      )}

      {activeTab === 'products' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
            <h3 style={{ margin: 0 }}>Products ({products.length})</h3>
            <button
              onClick={() => setShowAddProduct(true)}
              style={{
                padding: '8px 16px',
                background: '#2D6A4F',
                color: 'white',
                border: 'none',
                borderRadius: 6,
                cursor: 'pointer',
                fontWeight: 500
              }}
            >
              + Add Product
            </button>
          </div>

          {showAddProduct && (
            <div style={{
              background: '#f9fafb',
              borderRadius: 12,
              padding: 20,
              marginBottom: 16
            }}>
              <h4 style={{ marginTop: 0 }}>Add New Product</h4>
              <form onSubmit={handleAddProduct}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                  <input name="name" placeholder="Product Name *" required style={inputStyle} />
                  <input name="brand" placeholder="Brand" style={inputStyle} />
                  <input name="price" type="number" step="0.01" placeholder="Price *" required style={inputStyle} />
                  <input name="original_price" type="number" step="0.01" placeholder="Original Price (for discount)" style={inputStyle} />
                </div>
                <textarea name="description" placeholder="Description" style={{ ...inputStyle, width: '100%', minHeight: 80 }} />
                <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                  <button type="submit" style={{
                    padding: '8px 16px',
                    background: '#2D6A4F',
                    color: 'white',
                    border: 'none',
                    borderRadius: 6,
                    cursor: 'pointer'
                  }}>
                    Save Product
                  </button>
                  <button type="button" onClick={() => setShowAddProduct(false)} style={{
                    padding: '8px 16px',
                    background: '#e5e7eb',
                    color: '#374151',
                    border: 'none',
                    borderRadius: 6,
                    cursor: 'pointer'
                  }}>
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          )}

          {products.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', background: '#f9fafb', borderRadius: 12 }}>
              No products yet
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {products.map(product => (
                <div
                  key={product.id}
                  style={{
                    background: 'white',
                    borderRadius: 8,
                    padding: 16,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                  }}
                >
                  <div>
                    <h4 style={{ margin: 0, fontSize: 16 }}>{product.name}</h4>
                    <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: 14 }}>
                      {product.brand} • {product.category_name || 'Uncategorized'}
                    </p>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontWeight: 600, color: '#2D6A4F' }}>
                      €{product.price.toFixed(2)}
                      {product.original_price && product.original_price > product.price && (
                        <span style={{
                          marginLeft: 8,
                          color: '#9ca3af',
                          textDecoration: 'line-through',
                          fontWeight: 400
                        }}>
                          €{product.original_price.toFixed(2)}
                        </span>
                      )}
                    </div>
                    <span style={{
                      fontSize: 12,
                      color: product.is_active ? '#059669' : '#dc2626'
                    }}>
                      {product.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'integrations' && (
        <div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
            <h3 style={{ margin: 0 }}>E-shop Integrations</h3>
            <button
              onClick={() => setShowAddIntegration(true)}
              style={{
                padding: '8px 16px',
                background: '#2D6A4F',
                color: 'white',
                border: 'none',
                borderRadius: 6,
                cursor: 'pointer',
                fontWeight: 500
              }}
            >
              + Add Integration
            </button>
          </div>

          {showAddIntegration && (
            <div style={{
              background: '#f9fafb',
              borderRadius: 12,
              padding: 20,
              marginBottom: 16
            }}>
              <h4 style={{ marginTop: 0 }}>Add E-shop Integration</h4>
              <form onSubmit={handleAddIntegration}>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
                  <select name="type" required style={inputStyle}>
                    <option value="">Select Type *</option>
                    <option value="webhook">Webhook (Generic)</option>
                    <option value="woocommerce">WooCommerce</option>
                    <option value="shopify">Shopify</option>
                    <option value="opencart">OpenCart</option>
                    <option value="prestashop">PrestaShop</option>
                    <option value="custom">Custom API</option>
                  </select>
                  <input name="name" placeholder="Integration Name *" required style={inputStyle} />
                  <input name="api_url" placeholder="API URL" style={inputStyle} />
                  <input name="api_key" placeholder="API Key" style={inputStyle} />
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="submit" style={{
                    padding: '8px 16px',
                    background: '#2D6A4F',
                    color: 'white',
                    border: 'none',
                    borderRadius: 6,
                    cursor: 'pointer'
                  }}>
                    Save Integration
                  </button>
                  <button type="button" onClick={() => setShowAddIntegration(false)} style={{
                    padding: '8px 16px',
                    background: '#e5e7eb',
                    color: '#374151',
                    border: 'none',
                    borderRadius: 6,
                    cursor: 'pointer'
                  }}>
                    Cancel
                  </button>
                </div>
              </form>
            </div>
          )}

          {integrations.length === 0 ? (
            <div style={{ padding: 40, textAlign: 'center', background: '#f9fafb', borderRadius: 12 }}>
              <p style={{ margin: 0, color: '#6b7280' }}>No integrations configured</p>
              <p style={{ margin: '8px 0 0', fontSize: 14, color: '#9ca3af' }}>
                Add an integration to sync products from the store's e-shop
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {integrations.map(integration => (
                <div
                  key={integration.id}
                  style={{
                    background: 'white',
                    borderRadius: 8,
                    padding: 16,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.05)'
                  }}
                >
                  <div>
                    <h4 style={{ margin: 0, fontSize: 16 }}>{integration.name}</h4>
                    <p style={{ margin: '4px 0 0', color: '#6b7280', fontSize: 14 }}>
                      {integration.integration_type} •{' '}
                      {integration.last_sync_at
                        ? `Last sync: ${new Date(integration.last_sync_at).toLocaleString()}`
                        : 'Never synced'}
                    </p>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <span style={{
                      padding: '4px 8px',
                      borderRadius: 4,
                      fontSize: 12,
                      background: integration.is_active ? '#d1fae5' : '#fee2e2',
                      color: integration.is_active ? '#065f46' : '#991b1b'
                    }}>
                      {integration.is_active ? 'Active' : 'Inactive'}
                    </span>
                    <button
                      onClick={() => handleSync(integration.id)}
                      style={{
                        padding: '6px 12px',
                        background: '#3b82f6',
                        color: 'white',
                        border: 'none',
                        borderRadius: 4,
                        cursor: 'pointer',
                        fontSize: 13
                      }}
                    >
                      Sync Now
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  padding: '10px 12px',
  border: '1px solid #e5e7eb',
  borderRadius: 6,
  fontSize: 14
};
