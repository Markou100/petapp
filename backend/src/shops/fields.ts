// Reading request fields against a fixed list. Nothing from a request ever names a column.

export type FieldError = { error: string };

export function text(value: unknown, name: string, max: number, required = false): string | null | FieldError {
  if (value === undefined || value === null || value === '') {
    return required ? { error: `${name} is required` } : null;
  }
  if (typeof value !== 'string') return { error: `${name} must be text` };
  const trimmed = value.trim().replace(/\s+/g, ' ');
  if (!trimmed) return required ? { error: `${name} is required` } : null;
  if (trimmed.length > max) return { error: `${name} is too long` };
  return trimmed;
}

export function httpsUrl(value: unknown, name: string): string | null | FieldError {
  const read = text(value, name, 500);
  if (read === null || typeof read !== 'string') return read;
  // Written out in full: "https:example.com" is accepted by some readers and refused by others.
  if (!/^https:\/\/[^\s/?#]+/.test(read)) return { error: `${name} must start with https://` };
  try {
    const url = new URL(read);
    if (url.protocol !== 'https:' || !url.hostname) return { error: `${name} must start with https://` };
    return read;
  } catch {
    return { error: `${name} must be a web address` };
  }
}

export function phone(value: unknown, name: string): string | null | FieldError {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return { error: `${name} must be a phone number` };
  const cleaned = value.replace(/[\s().-]/g, '');
  return /^\+?[0-9]{8,15}$/.test(cleaned) ? cleaned : { error: `${name} must be a phone number` };
}

export function position(lat: unknown, lng: unknown): { lat: number | null; lng: number | null } | FieldError {
  const missing = (v: unknown) => v === undefined || v === null || v === '';
  if (missing(lat) && missing(lng)) return { lat: null, lng: null };
  if (typeof lat !== 'number' || typeof lng !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { error: 'lat and lng must both be numbers' };
  }
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return { error: 'lat and lng must be a place on the map' };
  return { lat, lng };
}

export const isError = (value: unknown): value is FieldError => typeof value === 'object' && value !== null && 'error' in value;
