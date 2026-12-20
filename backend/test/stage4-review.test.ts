import { dispatchDue, Sender } from '../src/push/dispatcher';
import { notify } from '../src/push/notify';
import { sendAfter } from '../src/push/quiet';
import { createFcmSender } from '../src/push/fcm';
import { generateKeyPair, exportPKCS8 } from 'jose';
import { addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

const day = new Date('2026-12-10T10:00:00Z');
const later = (minutes: number, from: Date = day) => new Date(from.getTime() + minutes * 60000);
const text = { title: { el: 'Τ', en: 'T' }, body: { el: 'Κ', en: 'B' } };
const outbox = async () => (await testPool.query('SELECT * FROM push_outbox ORDER BY created_at')).rows;
const addDevice = (user: TestUser, token: string) => api().post('/api/devices').set(user.auth).send({ token, platform: 'android', locale: 'el' });

function recorder(perToken: Record<string, 'sent' | 'unregistered' | 'fail'> = {}) {
  const calls: string[] = [];
  const sender: Sender = async (device) => {
    calls.push(device.token);
    const outcome = perToken[device.token] ?? 'sent';
    if (outcome === 'fail') throw new Error('upstream unavailable');
    return outcome;
  };
  return { sender, calls };
}

let owner: TestUser;
let coOwner: TestUser;
let carer: TestUser;
let rex: string;

beforeEach(async () => {
  await resetDatabase();
  owner = await newUser('owner@example.com');
  coOwner = await newUser('coowner@example.com');
  carer = await newUser('carer@example.com');
  rex = await addPet(owner.id, 'Rex');
  await addMember(rex, coOwner.id, 'owner');
  await addMember(rex, carer.id, 'carer');
  for (const [user, token] of [[owner, 'owner-phone'], [coOwner, 'coowner-phone'], [carer, 'carer-phone']] as const) {
    await addDevice(user, token);
  }
});

describe('access is checked again when a notification is delivered', () => {
  test('someone who lost access to the pet between queueing and sending gets nothing', async () => {
    await notify(testPool, [owner.id, coOwner.id], { kind: 'pet_shared', ...text, data: { pet_id: rex } }, day);
    await api().delete(`/api/pets/${rex}/members/${coOwner.id}`).set(owner.auth);
    const { sender, calls } = recorder();
    await dispatchDue(testPool, sender, day);
    expect(calls).toEqual(['owner-phone']);
    const dropped = (await outbox()).find((r) => r.user_id === coOwner.id);
    expect(dropped.failed_at).not.toBeNull();
    expect(dropped.last_error).toBe('no longer eligible');
  });

  test('an owner demoted to carer no longer gets what is for owners; a quiet refresh still reaches carers', async () => {
    await notify(testPool, [coOwner.id], { kind: 'pet_shared', ...text, data: { pet_id: rex } }, day);
    await notify(testPool, [carer.id], { kind: 'reminders_changed', ...text, data: { pet_id: rex } }, day);
    await api().put(`/api/pets/${rex}/members/${coOwner.id}`).set(owner.auth).send({ role: 'carer' });
    const { sender, calls } = recorder();
    await dispatchDue(testPool, sender, day);
    expect(calls).toEqual(['carer-phone']);
  });

  test('a notification about a pet that was deleted is never sent', async () => {
    await notify(testPool, [owner.id], { kind: 'pet_shared', ...text, data: { pet_id: rex } }, day);
    await api().delete(`/api/pets/${rex}`).set(owner.auth);
    const { sender, calls } = recorder();
    await dispatchDue(testPool, sender, day);
    expect(calls).toEqual([]);
  });

  test('a kind switched off after queueing is not sent', async () => {
    await notify(testPool, [owner.id], { kind: 'pet_shared', ...text, data: { pet_id: rex } }, day);
    await api().put('/api/notification-settings').set(owner.auth).send({ kinds: { pet_shared: false } });
    const { sender, calls } = recorder();
    await dispatchDue(testPool, sender, day);
    expect(calls).toEqual([]);
  });

  test('a held notification whose time arrives inside newly set quiet hours waits again, without using a retry', async () => {
    await notify(testPool, [owner.id], { kind: 'pet_shared', ...text, data: { pet_id: rex } }, day); // 12:00 Athens
    await api().put('/api/notification-settings').set(owner.auth).send({ quiet_start: '11:00', quiet_end: '14:00' });
    const { sender, calls } = recorder();
    await dispatchDue(testPool, sender, day);
    expect(calls).toEqual([]);
    const [row] = await outbox();
    expect(row.send_after).toEqual(new Date('2026-12-10T12:00:00Z')); // 14:00 Athens
    expect(row.attempts).toBe(0);
    await dispatchDue(testPool, sender, new Date('2026-12-10T12:00:00Z'));
    expect(calls).toEqual(['owner-phone']);
  });
});

describe('a phone that changes hands', () => {
  test("a phone re-registered to someone else while a batch is being sent does not get the first person's message", async () => {
    await addDevice(owner, 'second-phone');
    await notify(testPool, [owner.id], { kind: 'pet_shared', ...text, data: { pet_id: rex } }, day);
    const calls: string[] = [];
    const sender: Sender = async (device) => {
      calls.push(device.token);
      // While the first phone is being sent to, the second is signed out and taken over.
      if (calls.length === 1) await addDevice(carer, calls[0] === 'owner-phone' ? 'second-phone' : 'owner-phone');
      return 'sent';
    };
    await dispatchDue(testPool, sender, day);
    expect(calls.length).toBe(1);
  });

  test("a dead token is removed only from the account it was sent for", async () => {
    await notify(testPool, [owner.id], { kind: 'pet_shared', ...text, data: { pet_id: rex } }, day);
    const sender: Sender = async (device) => {
      // The phone is re-registered by someone else just as the service reports it dead for the first.
      await addDevice(carer, device.token);
      return 'unregistered';
    };
    await dispatchDue(testPool, sender, day);
    const rows = (await testPool.query("SELECT user_id FROM devices WHERE token = 'owner-phone'")).rows;
    expect(rows).toEqual([{ user_id: carer.id }]);
  });
});

describe('sending survives trouble', () => {
  test('a crash in the middle of a batch does not send again what was already delivered', async () => {
    await addDevice(owner, 'second-phone');
    await notify(testPool, [owner.id], { kind: 'pet_shared', ...text, data: { pet_id: rex } }, day);
    const first: string[] = [];
    const crashing: Sender = async (device) => {
      first.push(device.token);
      if (first.length === 2) throw Object.assign(new Error('process killed'), { fatal: true });
      return 'sent';
    };
    await dispatchDue(testPool, crashing, day).catch(() => undefined);
    const delivered = (await outbox())[0].delivered_tokens;
    expect(delivered).toEqual([first[0]]);

    const second = recorder();
    await dispatchDue(testPool, second.sender, later(10));
    expect(second.calls).toEqual([first[1]]);
  });

  test('rows being sent by a dispatcher that died are picked up again after their claim runs out', async () => {
    await notify(testPool, [owner.id], { kind: 'pet_shared', ...text, data: { pet_id: rex } }, day);
    await testPool.query('UPDATE push_outbox SET claimed_until = $1', [later(5)]);
    const { sender, calls } = recorder();
    await dispatchDue(testPool, sender, later(4));
    expect(calls).toEqual([]);
    await dispatchDue(testPool, sender, later(6));
    expect(calls).toEqual(['owner-phone']);
  });

  test('a retry is timed from when the failure happened, not from when the batch began', async () => {
    await notify(testPool, [owner.id], { kind: 'pet_shared', ...text, data: { pet_id: rex } }, day);
    let clock = day;
    const slowFailing: Sender = async () => {
      clock = later(3); // the failed attempt took three minutes
      throw new Error('upstream unavailable');
    };
    await dispatchDue(testPool, slowFailing, () => clock);
    expect((await outbox())[0].send_after).toEqual(later(4));
  });

  test('a retry that would land in quiet hours waits for them to end', async () => {
    const lateEvening = new Date('2026-12-10T19:59:00Z'); // 21:59 Athens, quiet from 22:00
    await notify(testPool, [owner.id], { kind: 'pet_shared', ...text, data: { pet_id: rex } }, lateEvening);
    const { sender } = recorder({ 'owner-phone': 'fail' });
    await dispatchDue(testPool, sender, lateEvening);
    expect((await outbox())[0].send_after).toEqual(new Date('2026-12-11T06:00:00Z'));
  });

  test('without Firebase settings nothing is thrown away: rows wait, and are sent once it is configured', async () => {
    await notify(testPool, [owner.id], { kind: 'pet_shared', ...text, data: { pet_id: rex } }, day);
    expect(await dispatchDue(testPool, null, day)).toEqual({ sent: 0, retried: 0, failed: 0 });
    const [waiting] = await outbox();
    expect(waiting.sent_at).toBeNull();
    expect(waiting.failed_at).toBeNull();
    const { sender, calls } = recorder();
    await dispatchDue(testPool, sender, later(60));
    expect(calls).toEqual(['owner-phone']);
  });

  test('a notification nobody could be sent within two days is dropped, configured or not', async () => {
    await notify(testPool, [owner.id], { kind: 'pet_shared', ...text, data: { pet_id: rex } }, day);
    const { sender, calls } = recorder();
    expect((await dispatchDue(testPool, null, later(60 * 49))).failed).toBe(1);
    expect((await outbox())[0].last_error).toBe('expired');
    await dispatchDue(testPool, sender, later(60 * 50));
    expect(calls).toEqual([]);
  });
});

describe('quiet hours on the nights the clocks change', () => {
  const athens = (d: Date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Athens', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(d);

  test('an end time that does not exist that night is never resolved to a moment before it', () => {
    // 29 March 2026: 03:00 jumps to 04:00, so 03:30 does not exist.
    const held = sendAfter('offer', new Date('2026-03-28T21:30:00Z'), { quiet_start: '22:00', quiet_end: '03:30' });
    expect(athens(held) >= '03:30').toBe(true);
    expect(held.getTime()).toBeGreaterThan(new Date('2026-03-29T00:59:00Z').getTime()); // after 02:59 local
  });

  test('an end time that happens twice that night resolves to the later one', () => {
    // 25 October 2026: 04:00 goes back to 03:00, so 03:30 happens twice.
    const held = sendAfter('offer', new Date('2026-10-24T20:30:00Z'), { quiet_start: '22:00', quiet_end: '03:30' });
    expect(held).toEqual(new Date('2026-10-25T01:30:00Z'));
  });
});

describe('the sender', () => {
  test('a "not found" answer that is not about the phone does not unregister it', async () => {
    const pair = await generateKeyPair('RS256', { extractable: true });
    const account = { projectId: 'wrong-project', clientEmail: 'svc@x', privateKey: await exportPKCS8(pair.privateKey) };
    const fetchImpl = (async (url: any) => {
      if (String(url).includes('oauth2')) return new Response(JSON.stringify({ access_token: 'a', expires_in: 3600 }), { status: 200 });
      return new Response(JSON.stringify({ error: { status: 'NOT_FOUND', message: 'Project not found' } }), { status: 404 });
    }) as unknown as typeof fetch;
    const row = { id: 'n', user_id: 'u', kind: 'pet_shared', title_el: '', title_en: '', body_el: '', body_en: '', data: {}, attempts: 0, delivered_tokens: [] };
    await expect(createFcmSender(account, fetchImpl)({ token: 't', platform: 'android', locale: 'el' }, row)).rejects.toThrow(/404/);
  });
});

describe('simultaneous requests', () => {
  test('two offers queued at the same moment cannot both pass the cap', async () => {
    for (const d of [-3, -2]) await notify(testPool, [owner.id], { kind: 'offer', ...text }, later(d * 24 * 60));
    const results = await Promise.all([1, 2, 3].map(() => notify(testPool, [owner.id], { kind: 'offer', ...text }, day)));
    expect(results.reduce((a, b) => a + b, 0)).toBe(1);
    const count = (await testPool.query("SELECT count(*)::int AS n FROM push_outbox WHERE kind = 'offer'")).rows[0].n;
    expect(count).toBe(3);
  });

  test('two settings changes at the same moment both take effect', async () => {
    await Promise.all([
      api().put('/api/notification-settings').set(owner.auth).send({ kinds: { offer: false } }),
      api().put('/api/notification-settings').set(owner.auth).send({ kinds: { pet_shared: false } }),
      api().put('/api/notification-settings').set(owner.auth).send({ quiet_start: '23:00' }),
    ]);
    const got = (await api().get('/api/notification-settings').set(owner.auth)).body;
    expect(got.kinds).toMatchObject({ offer: false, pet_shared: false });
    expect(got.quiet_start).toBe('23:00');
  });
});

test('the notification about a new member does not put a name chosen by that person on the lock screen', async () => {
  const joiner = await newUser('joiner@example.com');
  await testPool.query("UPDATE users SET name = 'Your vet (call 6900000000)' WHERE id = $1", [joiner.id]);
  const code = (await api().post(`/api/pets/${rex}/invitations`).set(owner.auth).send({ role: 'carer' })).body.code;
  await api().post('/api/invitations/accept').set(joiner.auth).send({ code });
  const rows = (await testPool.query("SELECT body_el, body_en FROM push_outbox WHERE kind = 'pet_shared'")).rows;
  expect(rows.length).toBe(2);
  expect(JSON.stringify(rows)).not.toContain('Your vet');
  expect(rows[0].body_en).toBe('Someone new now shares Rex');
  expect(rows[0].body_el).toBe('Κάποιος νέος μοιράζεται πλέον το κατοικίδιο Rex');
});

describe('reminders that follow a timeline entry', () => {
  const quiet = async () => (await testPool.query("SELECT user_id FROM push_outbox WHERE kind = 'reminders_changed'")).rows.map((r) => r.user_id).sort();

  test('adding, moving and deleting an entry with a next-due date tells the other members quietly', async () => {
    const created = await api().post(`/api/pets/${rex}/timeline`).set(owner.auth)
      .send({ type: 'vaccination', entry_date: '2026-12-01', title: 'Rabies', next_due_date: '2027-12-01' });
    expect(created.status).toBe(201);
    expect(await quiet()).toEqual([coOwner.id, carer.id].sort());

    await testPool.query('DELETE FROM push_outbox');
    await api().put(`/api/timeline/${created.body.id}`).set(owner.auth).send({ next_due_date: '2027-11-01' });
    expect(await quiet()).toEqual([coOwner.id, carer.id].sort());

    await testPool.query('DELETE FROM push_outbox');
    await api().delete(`/api/timeline/${created.body.id}`).set(coOwner.auth);
    expect(await quiet()).toEqual([owner.id, carer.id].sort());
  });

  test('an entry with no next-due date tells nobody', async () => {
    await api().post(`/api/pets/${rex}/timeline`).set(owner.auth).send({ type: 'note', entry_date: '2026-12-01', title: 'Walk', notes: 'Fine' });
    expect(await quiet()).toEqual([]);
  });
});

test('old finished rows are cleared out, and recent ones are kept for the weekly cap', async () => {
  await notify(testPool, [owner.id], { kind: 'pet_shared', ...text }, later(-9 * 24 * 60));
  await notify(testPool, [owner.id], { kind: 'pet_shared', ...text }, later(-6 * 24 * 60));
  await testPool.query('UPDATE push_outbox SET sent_at = created_at');
  await dispatchDue(testPool, recorder().sender, day);
  expect((await outbox()).length).toBe(1);
});
