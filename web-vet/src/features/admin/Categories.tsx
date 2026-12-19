import { useState, useEffect } from 'react';
import { api } from '../../api';

interface Category {
  id: string;
  name: string;
  slug: string;
  icon: string;
  sort_order: number;
}

export default function Categories() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);

  useEffect(() => {
    loadCategories();
  }, []);

  const loadCategories = async () => {
    try {
      const data = await api.getCategories();
      setCategories(data);
    } catch (error) {
      console.error('Failed to load categories:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);

    const name = formData.get('name') as string;
    const slug = name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');

    try {
      await api.createCategory({
        name,
        slug,
        icon: formData.get('icon') as string,
        sort_order: parseInt(formData.get('sort_order') as string) || 0
      });
      setShowAdd(false);
      form.reset();
      loadCategories();
    } catch (error) {
      console.error('Failed to create category:', error);
      alert('Failed to create category. Slug might already exist.');
    }
  };

  if (loading) {
    return <div style={{ padding: 40, textAlign: 'center' }}>Loading...</div>;
  }

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>Product Categories</h1>
        <button
          onClick={() => setShowAdd(true)}
          style={{
            padding: '10px 20px',
            background: '#2D6A4F',
            color: 'white',
            border: 'none',
            borderRadius: 8,
            cursor: 'pointer',
            fontWeight: 500
          }}
        >
          + Add Category
        </button>
      </div>

      {showAdd && (
        <div style={{
          background: 'white',
          borderRadius: 12,
          padding: 24,
          marginBottom: 24,
          boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
        }}>
          <h3 style={{ marginTop: 0, marginBottom: 16 }}>Add New Category</h3>
          <form onSubmit={handleAdd}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12, marginBottom: 16 }}>
              <input
                name="name"
                placeholder="Category Name *"
                required
                style={inputStyle}
              />
              <input
                name="icon"
                placeholder="Icon (e.g., restaurant, toys)"
                style={inputStyle}
              />
              <input
                name="sort_order"
                type="number"
                placeholder="Sort Order"
                defaultValue={categories.length + 1}
                style={inputStyle}
              />
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button type="submit" style={{
                padding: '10px 20px',
                background: '#2D6A4F',
                color: 'white',
                border: 'none',
                borderRadius: 6,
                cursor: 'pointer',
                fontWeight: 500
              }}>
                Create Category
              </button>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                style={{
                  padding: '10px 20px',
                  background: '#e5e7eb',
                  color: '#374151',
                  border: 'none',
                  borderRadius: 6,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}

      <div style={{
        background: 'white',
        borderRadius: 12,
        overflow: 'hidden',
        boxShadow: '0 1px 3px rgba(0,0,0,0.1)'
      }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr style={{ background: '#f9fafb' }}>
              <th style={thStyle}>Order</th>
              <th style={thStyle}>Name</th>
              <th style={thStyle}>Slug</th>
              <th style={thStyle}>Icon</th>
            </tr>
          </thead>
          <tbody>
            {categories.map(cat => (
              <tr key={cat.id} style={{ borderTop: '1px solid #e5e7eb' }}>
                <td style={{ ...tdStyle, width: 80, textAlign: 'center' }}>
                  <span style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: 28,
                    height: 28,
                    background: '#f3f4f6',
                    borderRadius: '50%',
                    fontSize: 14,
                    fontWeight: 500
                  }}>
                    {cat.sort_order}
                  </span>
                </td>
                <td style={tdStyle}>
                  <span style={{ fontWeight: 500 }}>{cat.name}</span>
                </td>
                <td style={tdStyle}>
                  <code style={{
                    background: '#f3f4f6',
                    padding: '4px 8px',
                    borderRadius: 4,
                    fontSize: 13
                  }}>
                    {cat.slug}
                  </code>
                </td>
                <td style={tdStyle}>
                  {cat.icon || '-'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {categories.length === 0 && (
          <div style={{ padding: 40, textAlign: 'center', color: '#6b7280' }}>
            No categories yet
          </div>
        )}
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  padding: '10px 12px',
  border: '1px solid #e5e7eb',
  borderRadius: 6,
  fontSize: 14
};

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
