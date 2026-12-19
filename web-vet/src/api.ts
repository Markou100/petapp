function resolveApiUrl(): string {
  const configured = import.meta.env.VITE_API_URL;
  if (configured) return configured.replace(/\/+$/, '');
  if (import.meta.env.DEV) return 'http://localhost:3000/api';
  throw new Error('VITE_API_URL is not set');
}

const API_URL = resolveApiUrl();

export const getToken = () => localStorage.getItem('token');
export const setToken = (token: string) => localStorage.setItem('token', token);
export const clearToken = () => localStorage.removeItem('token');

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const token = getToken();
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options?.headers,
    },
  });

  if (response.status === 204) return null as T;

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || 'Request failed');
  }

  return data;
}

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: { id: string; email: string; role: string } }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  getProfile: () => request<{ id: string; email: string; role: string; name: string }>('/users/me'),

  // ============== ADMIN: STORES ==============
  getPendingStores: () =>
    request<Array<{
      id: string;
      name: string;
      email: string;
      phone: string;
      address: string;
      city: string;
      postal_code: string;
      status: string;
      owner_name: string;
      owner_email: string;
      created_at: string;
    }>>('/stores/admin/pending'),

  updateStoreStatus: (id: string, status: string, status_notes?: string) =>
    request(`/stores/admin/${id}/status`, {
      method: 'PUT',
      body: JSON.stringify({ status, status_notes }),
    }),

  getAllStores: (params?: { status?: string; postal_code?: string }) => {
    const query = new URLSearchParams(params as any).toString();
    return request<Array<{
      id: string;
      name: string;
      email: string;
      city: string;
      postal_code: string;
      status: string;
      created_at: string;
    }>>(`/stores${query ? `?${query}` : ''}`);
  },

  getStore: (id: string) =>
    request<{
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
    }>(`/stores/${id}`),

  // ============== ADMIN: PRODUCTS ==============
  getProducts: (params?: { store_id?: string; category_id?: string; has_discount?: string }) => {
    const query = new URLSearchParams(params as any).toString();
    return request<Array<{
      id: string;
      name: string;
      brand: string;
      price: number;
      original_price: number;
      store_name: string;
      category_name: string;
      is_active: boolean;
    }>>(`/stores/products${query ? `?${query}` : ''}`);
  },

  createProduct: (data: {
    store_id: string;
    category_id?: string;
    name: string;
    description?: string;
    brand?: string;
    price: number;
    original_price?: number;
    image_url?: string;
  }) =>
    request('/stores/products', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateProduct: (id: string, data: Partial<{
    name: string;
    price: number;
    original_price: number;
    is_active: boolean;
  }>) =>
    request(`/stores/products/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteProduct: (id: string) =>
    request(`/stores/products/${id}`, { method: 'DELETE' }),

  // ============== ADMIN: CATEGORIES ==============
  getCategories: () =>
    request<Array<{
      id: string;
      name: string;
      slug: string;
      icon: string;
      sort_order: number;
    }>>('/stores/categories'),

  createCategory: (data: { name: string; slug: string; icon?: string; sort_order?: number }) =>
    request('/stores/categories', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // ============== ADMIN: INTEGRATIONS ==============
  getStoreIntegrations: (storeId: string) =>
    request<Array<{
      id: string;
      integration_type: string;
      name: string;
      is_active: boolean;
      last_sync_at: string;
      last_sync_status: string;
    }>>(`/stores/${storeId}/integrations`),

  createIntegration: (data: {
    store_id: string;
    integration_type: string;
    name: string;
    api_url?: string;
    api_key?: string;
  }) =>
    request('/stores/integrations', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  triggerSync: (integrationId: string) =>
    request(`/stores/integrations/${integrationId}/sync`, { method: 'POST' }),
};
