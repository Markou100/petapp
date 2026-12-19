const API_URL = 'http://localhost:3000/api';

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

async function uploadFile<T>(path: string, formData: FormData): Promise<T> {
  const token = getToken();
  const response = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: formData,
  });

  if (response.status === 204) return null as T;

  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || 'Upload failed');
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

  getAssignedPets: () =>
    request<Array<{ id: string; name: string; species: string; breed: string; owner_name: string; owner_email: string }>>(
      '/vet/assigned-pets'
    ),

  getPet: (id: string) =>
    request<{ id: string; name: string; species: string; breed: string; date_of_birth: string; weight_kg: number; notes: string }>(
      `/pets/${id}`
    ),

  getVaccinations: (petId: string) =>
    request<Array<{ id: string; vaccine_name: string; date_administered: string; next_due_date: string }>>(
      `/medical/pets/${petId}/vaccinations`
    ),

  getMedicalHistory: (petId: string) =>
    request<Array<{ id: string; date: string; description: string; attachment_url: string }>>(
      `/medical/pets/${petId}/history`
    ),

  addMedicalEntry: (petId: string, data: { date: string; description: string }) =>
    request(`/medical/pets/${petId}/history`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  addMedicalEntryWithFile: (petId: string, date: string, description: string, file?: File) => {
    const formData = new FormData();
    formData.append('date', date);
    formData.append('description', description);
    if (file) {
      formData.append('attachment', file);
    }
    return uploadFile(`/medical/pets/${petId}/history`, formData);
  },

  getMessages: (petId: string) =>
    request<Array<{ id: string; content: string; sender_name: string; sender_role: string; created_at: string; image_url?: string }>>(
      `/chat/pets/${petId}/messages`
    ),

  sendMessage: (petId: string, content: string) =>
    request(`/chat/pets/${petId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),

  sendMessageWithImage: (petId: string, file: File) => {
    const formData = new FormData();
    formData.append('image', file);
    return uploadFile(`/chat/pets/${petId}/messages`, formData);
  },

  getConversations: () =>
    request<Array<{ pet_id: string; pet_name: string; owner_name: string; last_message: string }>>('/chat/conversations'),
};
