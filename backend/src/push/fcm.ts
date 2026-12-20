import { importPKCS8, SignJWT } from 'jose';
import { KINDS } from './kinds';
import type { Device, OutboxRow, Sender } from './dispatcher';

export interface FirebaseAccount {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

// The message for one phone, as Firebase Cloud Messaging expects it.
export function buildFcmMessage(device: Device, row: Pick<OutboxRow, 'kind' | 'title_el' | 'title_en' | 'body_el' | 'body_en' | 'data'>) {
  const greek = device.locale === 'el';
  // The service accepts text values only.
  const data: Record<string, string> = { kind: row.kind };
  for (const [key, value] of Object.entries(row.data ?? {})) {
    data[key] = typeof value === 'string' ? value : JSON.stringify(value);
  }

  if (KINDS[row.kind]?.visible === false) {
    // Nothing to show: wake the app so it refreshes.
    return {
      token: device.token,
      data,
      android: { priority: 'high' },
      apns: {
        headers: { 'apns-push-type': 'background', 'apns-priority': '5' },
        payload: { aps: { 'content-available': 1 } },
      },
    } as any;
  }

  return {
    token: device.token,
    notification: { title: greek ? row.title_el : row.title_en, body: greek ? row.body_el : row.body_en },
    data,
    android: { priority: 'high' },
    apns: { headers: { 'apns-push-type': 'alert', 'apns-priority': '10' }, payload: { aps: { sound: 'default' } } },
  } as any;
}

// Sends through Firebase Cloud Messaging's HTTP API, signing in as the service account.
export function createFcmSender(account: FirebaseAccount, fetchImpl: typeof fetch = fetch): Sender {
  let access: { token: string; expiresAt: number } | null = null;

  async function accessToken(): Promise<string> {
    // Reused until a minute before it expires.
    if (access && access.expiresAt - 60_000 > Date.now()) return access.token;

    const key = await importPKCS8(account.privateKey, 'RS256');
    const assertion = await new SignJWT({ scope: SCOPE })
      .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
      .setIssuer(account.clientEmail)
      .setAudience(TOKEN_URL)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(key);

    const response = await fetchImpl(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }).toString(),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Firebase sign-in failed (${response.status})`);
    const body = (await response.json()) as { access_token: string; expires_in: number };
    access = { token: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
    return access.token;
  }

  return async (device, row) => {
    const token = await accessToken();
    const response = await fetchImpl(`https://fcm.googleapis.com/v1/projects/${account.projectId}/messages:send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: buildFcmMessage(device, row) }),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return 'sent';

    const body = (await response.json().catch(() => null)) as any;
    const codes: string[] = (body?.error?.details ?? []).map((d: any) => d?.errorCode).filter(Boolean);
    // This phone is no longer registered with the service: stop sending to it.
    // Only that specific answer: a wrong project also answers "not found", and must not wipe phones.
    if (codes.includes('UNREGISTERED')) return 'unregistered';

    throw new Error(`Firebase refused the message (${response.status} ${body?.error?.status ?? ''})`.trim());
  };
}
