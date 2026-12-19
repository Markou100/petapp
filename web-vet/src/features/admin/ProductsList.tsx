import { useState, useEffect } from 'react';
import { api } from '../../api';

interface Product {
  id: string;
  name: string;
  brand: string;
  price: number;
  original_price: number;
  store_name: string;
  category_name: string;
  is_active: boolean;
}

interface Category {
  id: string;
  name: string;
  slug: string;
}

export default function ProductsList() {
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<{ category_id?: string; has_discount?: string }>({});

  useEffect(() => {
    loadData();
  }, [filter]);

  const loadData = async () => {
    try {
      const [productsData, categoriesData] = await Promise.all([
        api.getProducts(filter),
        api.getCategories()
      ]);
      setProducts(productsData);
      setCategories(categoriesData);
    } catch (error) {
      console.error('Failed to load products:', error);
    } finally {
      setLoading(false);
    }
  };

  const discountedCount = products.filter(p => p.original_price && p.original_price > p.price).length;

  if (loading) {
    return <div style={{ padding: 40, textAlign: 'center' }}>Loading products...</div>;
  }

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>All Products</h1>
        <div style={{ display: 'flex', gap: 12 }}>
          <span style={{
            background: '#dbeafe',
            color: '#1e40af',
            padding: '6px 12px',
            borderRadius: 8,
            fontSize: 14
          }}>
            {products.length} total
          </span>
          {discountedCount > 0 && (
            <span style={{
              background: '#fee2e2',
              color: '#991b1b',
              padding: '6px 12px',
              borderRadius: 8,
              fontSize: 14
            }}>
              {discountedCount} with discounts
            </span>
          )}
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 24 }}>
        <select
          value={filter.category_id || ''}
          onChange={e => setFilter({ ...filter, category_id: e.target.value || undefined })}
          style={{
            padding: '8px 12px',
            border: '1px solid #e5e7eb',
            borderRadius: 8,
            fontSize: 14,
            minWidth: 150
          }}
        >
          <option value="">All Categories</option>
          {categories.map(cat => (
            <option key={cat.id} value={cat.id}>{cat.name}</option>
          ))}
        </select>

        <button
          onClick={() => setFilter({ ...filter, has_discount: filter.has_discount === 'true' ? undefined : 'true' })}
          style={{
            padding: '8px 16px',
            border: 'none',
            borderRadius: 8,
            background: filter.has_discount === 'true' ? '#ef4444' : '#f3f4f6',
            color: filter.has_discount === 'true' ? 'white' : '#374151',
            cursor: 'pointer',
            fontWeight: 500
          }}
        >
          On Sale Only
        </button>
      </div>

      {/* Products table */}
      {products.length === 0 ? (
        <div style={{ padding: 40, textAlign: 'center', background: '#f9fafb', borderRadius: 12 }}>
          No products found
        </div>
      ) : (
        <div style={{ background: 'white', borderRadius: 12, overflow: 'hidden', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ background: '#f9fafb' }}>
                <th style={thStyle}>Product</th>
                <th style={thStyle}>Store</th>
                <th style={thStyle}>Category</th>
                <th style={{ ...thStyle, textAlign: 'right' }}>Price</th>
                <th style={{ ...thStyle, textAlign: 'center' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {products.map(product => {
                const hasDiscount = product.original_price && product.original_price > product.price;
                const discountPct = hasDiscount
                  ? Math.round(((product.original_price - product.price) / product.original_price) * 100)
                  : 0;

                return (
                  <tr key={product.id} style={{ borderTop: '1px solid #e5e7eb' }}>
                    <td style={tdStyle}>
                      <div style={{ fontWeight: 500 }}>{product.name}</div>
                      <div style={{ color: '#6b7280', fontSize: 13 }}>{product.brand}</div>
                    </td>
                    <td style={tdStyle}>{product.store_name}</td>
                    <td style={tdStyle}>{product.category_name || '-'}</td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}>
                      <div style={{ fontWeight: 600, color: hasDiscount ? '#dc2626' : '#2D6A4F' }}>
                        €{product.price.toFixed(2)}
                      </div>
                      {hasDiscount && (
                        <div style={{ fontSize: 12 }}>
                          <span style={{ color: '#9ca3af', textDecoration: 'line-through' }}>
                            €{product.original_price.toFixed(2)}
                          </span>
                          <span style={{
                            marginLeft: 6,
                            background: '#fee2e2',
                            color: '#dc2626',
                            padding: '2px 6px',
                            borderRadius: 4,
                            fontWeight: 500
                          }}>
                            -{discountPct}%
                          </span>
                        </div>
                      )}
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'center' }}>
                      <span style={{
                        padding: '4px 8px',
                        borderRadius: 4,
                        fontSize: 12,
                        background: product.is_active ? '#d1fae5' : '#fee2e2',
                        color: product.is_active ? '#065f46' : '#991b1b'
                      }}>
                        {product.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const thStyle: React.CSSProperties = {
  padding: '12px 16px',
  textAlign: 'left',
  fontWeight: 600,
  fontSize: 13,
  color: '#6b7280'
};

const tdStyle: React.CSSProperties = {
  padding: '12px 16px',
  fontSize: 14
};
