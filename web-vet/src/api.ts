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

export type ShopStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export interface Shop {
  id: string;
  name: string;
  description: string | null;
  address: string | null;
  city: string | null;
  postal_code: string | null;
  phone: string | null;
  website: string | null;
  hours: string | null;
  brands: string[];
  lat: number | null;
  lng: number | null;
  status: ShopStatus;
  status_note?: string | null;
  owner_email?: string | null;
}

export type ShopInput = Partial<Omit<Shop, 'id' | 'status' | 'status_note' | 'owner_email'>>;

export interface Offer {
  id: string;
  title: string;
  brand: string | null;
  product: string | null;
  item_type: string | null;
  discount: string;
  starts_on: string;
  ends_on: string;
  how: 'in_shop' | 'shipped' | 'delivery';
  link_url: string | null;
  contact_phone: string | null;
  coupon_code: string | null;
  status: 'scheduled' | 'active' | 'ended' | 'withdrawn';
  told: number;
  taps: number;
  used: number;
}

export type OfferInput = Partial<Omit<Offer, 'id' | 'status' | 'told' | 'taps' | 'used'>>;

export interface Demand {
  kind: 'brand' | 'product' | 'type';
  text: string;
  owners: number;
}

export type ListingType = 'shop' | 'place';

export interface Place {
  id: string;
  name: string;
  kind: 'cafe' | 'bar' | 'restaurant' | 'other';
  description: string | null;
  address: string | null;
  city: string | null;
  postal_code: string | null;
  phone: string | null;
  website: string | null;
  hours: string | null;
  lat: number | null;
  lng: number | null;
  pets_allowed: 'inside' | 'outside';
  water_bowl: boolean;
  size_limit: string | null;
  photo_url: string | null;
  hidden: boolean;
}

export type PlaceInput = Partial<Omit<Place, 'id' | 'photo_url' | 'hidden'>>;

export interface Report {
  id: string;
  type: ListingType;
  listing_id: string;
  listing_name: string | null;
  reason: string;
  created_at: string;
  reporter_email: string;
}

export interface FoundPostRow {
  id: string;
  photo_url: string | null;
  description: string | null;
  contact: string | null;
  created_at: string;
  author_email: string;
  reports: number;
  reasons: string[];
}

export interface Flagged {
  id: string;
  name: string;
  city: string | null;
  hidden: boolean;
  no_answers: number;
  yes_answers: number;
}

// The server's own address, for pictures it serves outside /api.
export const SERVER_URL = API_URL.replace(/\/api$/, '');

// A request that is not JSON: a file going up, or a picture coming down.
async function raw(path: string, options: RequestInit): Promise<Response> {
  const token = getToken();
  const response = await fetch(`${API_URL}${path}`, { ...options, headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || 'Request failed');
  }
  return response;
}

const send = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string; user: { id: string; email: string; role: string } }>('/auth/login', send('POST', { email, password })),

  getProfile: () => request<{ id: string; email: string; role: string; name: string }>('/users/me'),

  // A shop, as the person who keeps it sees it.
  myShops: () => request<Shop[]>('/shops/mine'),
  getShop: (id: string) => request<Shop>(`/shops/${id}`),
  registerShop: (shop: ShopInput) => request<Shop>('/shops', send('POST', shop)),
  updateShop: (id: string, shop: ShopInput) => request<Shop>(`/shops/${id}`, send('PUT', shop)),

  offers: (shopId: string) => request<Offer[]>(`/shops/${shopId}/offers`),
  createOffer: (shopId: string, offer: OfferInput) => request<Offer>(`/shops/${shopId}/offers`, send('POST', offer)),
  withdrawOffer: (offerId: string) => request<null>(`/shop-offers/${offerId}`, send('DELETE')),
  redeem: (shopId: string, code: string) => request<{ offer: string; discount: string }>(`/shops/${shopId}/redeem`, send('POST', { code })),
  demand: (shopId: string) => request<Demand[]>(`/shops/${shopId}/demand`),

  // Shared by shops and places.
  sticker: (type: ListingType, id: string) => request<{ code: string; url: string }>(`/listings/${type}/${id}/sticker`),
  stickerImage: async (type: ListingType, id: string) => URL.createObjectURL(await (await raw(`/listings/${type}/${id}/sticker.svg`, {})).blob()),
  replaceSticker: (type: ListingType, id: string) => request<{ code: string; url: string }>(`/listings/${type}/${id}/sticker`, send('POST')),
  uploadPhoto: async (type: ListingType, id: string, file: File) => {
    const body = new FormData();
    body.append('photo', file);
    return (await raw(`/listings/${type}/${id}/photo`, { method: 'POST', body })).json() as Promise<{ photo_url: string }>;
  },

  removePhoto: (type: ListingType, id: string) => request<null>(`/listings/${type}/${id}/photo`, send('DELETE')),

  adminPlaces: () => request<Place[]>('/admin/places'),
  adminCreatePlace: (place: PlaceInput) => request<Place>('/admin/places', send('POST', place)),
  adminUpdatePlace: (id: string, place: PlaceInput) => request<Place>(`/admin/places/${id}`, send('PUT', place)),
  adminHidePlace: (id: string, hidden: boolean) => request<Place>(`/admin/places/${id}/hidden`, send('PUT', { hidden })),
  adminFoundPosts: () => request<FoundPostRow[]>('/admin/found-posts'),
  adminRemoveFoundPost: (id: string) => request<null>(`/admin/found-posts/${id}`, send('DELETE')),
  adminReports: () => request<Report[]>('/admin/reports'),
  adminResolveReport: (id: string) => request<null>(`/admin/reports/${id}/resolve`, send('PUT')),
  adminFlagged: () => request<Flagged[]>('/admin/flagged'),

  // Admin only.
  adminShops: (status?: ShopStatus) => request<Shop[]>(`/admin/shops${status ? `?status=${status}` : ''}`),
  adminSetStatus: (id: string, status: ShopStatus, note?: string) => request<Shop>(`/admin/shops/${id}/status`, send('PUT', { status, note })),
  adminSetOwner: (id: string, email: string) => request<Shop>(`/admin/shops/${id}/owner`, send('PUT', { email })),
};
