import { generateKeyPair, exportPKCS8, jwtVerify } from 'jose';
import { loadEnv } from '../src/config/env';
import { buildFcmMessage, createFcmSender } from '../src/push/fcm';

const good = { DATABASE_URL: 'postgresql://x/y', JWT_SECRET: 'a'.repeat(32) };
const row = {
  id: 'n1', user_id: 'u1', attempts: 0, delivered_tokens: [] as string[], kind: 'pet_shared', title_el: 'Νέο μέλος', title_en: 'New member',
  body_el: 'Ο Νίκος μοιράζεται πλέον τον Ρεξ', body_en: 'Nikos now shares Rex', data: { pet_id: 'p1' } as Record<string, unknown>,
};
const android = { token: 'tok-a', platform: 'android', locale: 'el' };
const iphone = { token: 'tok-i', platform: 'ios', locale: 'en' };

test("a visible message carries the title and body in the device's language, and its data", () => {
  expect(buildFcmMessage(android, row)).toMatchObject({
    token: 'tok-a',
    notification: { title: 'Νέο μέλος', body: 'Ο Νίκος μοιράζεται πλέον τον Ρεξ' },
    data: { kind: 'pet_shared', pet_id: 'p1' },
  });
  expect(buildFcmMessage(iphone, row).notification).toEqual({ title: 'New member', body: 'Nikos now shares Rex' });
});

test('a quiet refresh carries no visible part and asks for background delivery on both systems', () => {
  const quiet = buildFcmMessage(iphone, { ...row, kind: 'reminders_changed', data: {} });
  expect(quiet.notification).toBeUndefined();
  expect(quiet.data).toEqual({ kind: 'reminders_changed' });
  expect(quiet.android.priority).toBe('high');
  expect(quiet.apns.headers['apns-push-type']).toBe('background');
  expect(quiet.apns.payload.aps['content-available']).toBe(1);
});

test('data values are always text, as the service requires', () => {
  const message = buildFcmMessage(android, { ...row, data: { count: 3, flag: true, nested: { a: 1 } } as any });
  for (const value of Object.values(message.data)) expect(typeof value).toBe('string');
});

describe('the sender', () => {
  let account: { projectId: string; clientEmail: string; privateKey: string };
  let publicKey: any;

  beforeAll(async () => {
    const pair = await generateKeyPair('RS256', { extractable: true });
    publicKey = pair.publicKey;
    account = { projectId: 'petapp-test', clientEmail: 'svc@petapp-test.iam.gserviceaccount.com', privateKey: await exportPKCS8(pair.privateKey) };
  });

  function fakeFetch(answers: { send?: () => { status: number; body: unknown }; expiresIn?: number } = {}) {
    const calls: Array<{ url: string; body: string; auth?: string }> = [];
    const impl = async (url: any, init: any) => {
      calls.push({ url: String(url), body: String(init?.body ?? ''), auth: init?.headers?.Authorization });
      if (String(url).includes('oauth2.googleapis.com')) {
        return new Response(JSON.stringify({ access_token: `access-${calls.length}`, expires_in: answers.expiresIn ?? 3600 }), { status: 200 });
      }
      const answer = answers.send ? answers.send() : { status: 200, body: { name: 'projects/x/messages/1' } };
      return new Response(JSON.stringify(answer.body), { status: answer.status });
    };
    return { impl: impl as unknown as typeof fetch, calls };
  }

  test('signs a request for an access token as the service account, then sends with it', async () => {
    const { impl, calls } = fakeFetch();
    const send = createFcmSender(account, impl);
    expect(await send(android, row)).toBe('sent');

    const assertion = new URLSearchParams(calls[0].body).get('assertion')!;
    const { payload } = await jwtVerify(assertion, publicKey);
    expect(payload.iss).toBe(account.clientEmail);
    expect(payload.aud).toBe('https://oauth2.googleapis.com/token');
    expect(payload.scope).toBe('https://www.googleapis.com/auth/firebase.messaging');

    expect(calls[1].url).toBe('https://fcm.googleapis.com/v1/projects/petapp-test/messages:send');
    expect(calls[1].auth).toBe('Bearer access-1');
    expect(JSON.parse(calls[1].body).message.token).toBe('tok-a');
  });

  test('asks for the access token once and reuses it; asks again when it is near expiry', async () => {
    const fresh = fakeFetch();
    const send = createFcmSender(account, fresh.impl);
    await send(android, row);
    await send(iphone, row);
    expect(fresh.calls.filter((c) => c.url.includes('oauth2')).length).toBe(1);

    const shortLived = fakeFetch({ expiresIn: 30 });
    const send2 = createFcmSender(account, shortLived.impl);
    await send2(android, row);
    await send2(android, row);
    expect(shortLived.calls.filter((c) => c.url.includes('oauth2')).length).toBe(2);
  });

  test('a token the service no longer knows answers unregistered; other failures throw', async () => {
    const gone = fakeFetch({ send: () => ({ status: 404, body: { error: { status: 'NOT_FOUND', details: [{ errorCode: 'UNREGISTERED' }] } } }) });
    expect(await createFcmSender(account, gone.impl)(android, row)).toBe('unregistered');

    const down = fakeFetch({ send: () => ({ status: 503, body: { error: { status: 'UNAVAILABLE' } } }) });
    await expect(createFcmSender(account, down.impl)(android, row)).rejects.toThrow(/503/);

    const bad = fakeFetch({ send: () => ({ status: 400, body: { error: { status: 'INVALID_ARGUMENT' } } }) });
    await expect(createFcmSender(account, bad.impl)(android, row)).rejects.toThrow(/400/);
  });

  test('an error never includes the access token or the private key', async () => {
    const down = fakeFetch({ send: () => ({ status: 500, body: { error: { message: 'boom' } } }) });
    const error = await createFcmSender(account, down.impl)(android, row).catch((e) => e);
    expect(String(error.message)).not.toContain('access-');
    expect(String(error.message)).not.toContain('PRIVATE KEY');
  });
});

describe('settings', () => {
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64');

  test('missing means not configured', () => {
    expect(loadEnv(good).firebase).toBeUndefined();
  });

  test('a complete service account is read', () => {
    const env = loadEnv({ ...good, FIREBASE_SERVICE_ACCOUNT: encode({ project_id: 'p', client_email: 'e@x', private_key: '-----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----\n' }) });
    expect(env.firebase).toMatchObject({ projectId: 'p', clientEmail: 'e@x' });
  });

  test('malformed base64 or JSON, or a missing key, fails the settings check without echoing the value', () => {
    for (const value of ['not base64 json', encode({ project_id: 'p' }), encode('a string')]) {
      const error = (() => {
        try {
          loadEnv({ ...good, FIREBASE_SERVICE_ACCOUNT: value });
        } catch (e) {
          return e as Error;
        }
      })();
      expect(error?.message).toMatch(/FIREBASE_SERVICE_ACCOUNT/);
      expect(error?.message).not.toContain(value);
    }
  });
});
