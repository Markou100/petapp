import { notify } from '../src/push/notify';
import { sendAfter } from '../src/push/quiet';
import { api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

const quiet = { quiet_start: '22:00', quiet_end: '08:00' };
const at = (iso: string) => new Date(iso);
const text = { title: { el: 'Τίτλος', en: 'Title' }, body: { el: 'Κείμενο', en: 'Body' } };

describe('when a notification is due', () => {
  test('in the daytime it is due at once', () => {
    const now = at('2026-12-10T10:00:00Z'); // 12:00 in Athens
    expect(sendAfter('pet_shared', now, quiet)).toEqual(now);
  });

  test('a holdable one at 23:30 Athens waits for 08:00 the next morning, summer and winter', () => {
    // Summer: Athens is UTC+3. 23:30 on 10 July is 20:30 UTC; 08:00 on 11 July is 05:00 UTC.
    expect(sendAfter('pet_shared', at('2026-07-10T20:30:00Z'), quiet)).toEqual(at('2026-07-11T05:00:00Z'));
    // Winter: Athens is UTC+2. 23:30 on 10 December is 21:30 UTC; 08:00 on 11 December is 06:00 UTC.
    expect(sendAfter('pet_shared', at('2026-12-10T21:30:00Z'), quiet)).toEqual(at('2026-12-11T06:00:00Z'));
  });

  test('at 03:00 it waits for 08:00 the same day', () => {
    expect(sendAfter('offer', at('2026-12-11T01:00:00Z'), quiet)).toEqual(at('2026-12-11T06:00:00Z'));
  });

  test('exactly at the start it is held, exactly at the end it is not', () => {
    expect(sendAfter('offer', at('2026-12-10T20:00:00Z'), quiet)).toEqual(at('2026-12-11T06:00:00Z'));
    const end = at('2026-12-11T06:00:00Z');
    expect(sendAfter('offer', end, quiet)).toEqual(end);
  });

  test('the night the clocks change still ends at 08:00 local time', () => {
    // 29 March 2026: clocks go forward at 03:00. 23:30 on the 28th is 21:30 UTC (still UTC+2);
    // 08:00 on the 29th is 05:00 UTC (now UTC+3).
    expect(sendAfter('offer', at('2026-03-28T21:30:00Z'), quiet)).toEqual(at('2026-03-29T05:00:00Z'));
  });

  test('quiet hours that do not cross midnight hold only inside them', () => {
    const siesta = { quiet_start: '13:00', quiet_end: '15:00' };
    const inside = at('2026-12-10T12:00:00Z'); // 14:00 Athens
    expect(sendAfter('offer', inside, siesta)).toEqual(at('2026-12-10T13:00:00Z'));
    const outside = at('2026-12-10T21:30:00Z'); // 23:30 Athens
    expect(sendAfter('offer', outside, siesta)).toEqual(outside);
  });

  test('equal start and end mean no quiet hours', () => {
    const now = at('2026-12-10T23:00:00Z');
    expect(sendAfter('offer', now, { quiet_start: '00:00', quiet_end: '00:00' })).toEqual(now);
  });

  test('news about your own missing pet, and quiet refreshes, are never held', () => {
    const night = at('2026-12-10T23:00:00Z');
    expect(sendAfter('own_pet_alert', night, quiet)).toEqual(night);
    expect(sendAfter('reminders_changed', night, quiet)).toEqual(night);
  });
});

describe('what gets queued', () => {
  let maria: TestUser;
  let nikos: TestUser;
  const day = at('2026-12-10T10:00:00Z');
  const rows = async () => (await testPool.query('SELECT user_id, kind, title_el, title_en, body_en, data, send_after FROM push_outbox ORDER BY created_at, user_id')).rows;

  beforeEach(async () => {
    await resetDatabase();
    maria = await newUser('maria@example.com');
    nikos = await newUser('nikos@example.com');
  });

  test('one row per recipient, with both languages and the data, and none for a duplicate id', async () => {
    const queued = await notify(testPool, [maria.id, nikos.id, maria.id], { kind: 'pet_shared', ...text, data: { pet_id: 'p1' } }, day);
    expect(queued).toBe(2);
    const all = await rows();
    expect(all.map((r) => r.user_id).sort()).toEqual([maria.id, nikos.id].sort());
    expect(all[0]).toMatchObject({ kind: 'pet_shared', title_el: 'Τίτλος', title_en: 'Title', body_en: 'Body', data: { pet_id: 'p1' } });
    expect(all[0].send_after).toEqual(day);
  });

  test('a switched-off kind queues nothing for that person; the quiet refresh cannot be switched off', async () => {
    await api().put('/api/notification-settings').set(maria.auth).send({ kinds: { pet_shared: false } });
    expect(await notify(testPool, [maria.id, nikos.id], { kind: 'pet_shared', ...text }, day)).toBe(1);
    expect((await rows()).map((r) => r.user_id)).toEqual([nikos.id]);
    expect(await notify(testPool, [maria.id], { kind: 'reminders_changed', ...text }, day)).toBe(1);
  });

  test("each person's own quiet hours decide when theirs is due", async () => {
    await api().put('/api/notification-settings').set(nikos.auth).send({ quiet_start: '00:00', quiet_end: '00:00' });
    const night = at('2026-12-10T21:30:00Z');
    await notify(testPool, [maria.id, nikos.id], { kind: 'pet_shared', ...text }, night);
    const byUser = Object.fromEntries((await rows()).map((r) => [r.user_id, r.send_after]));
    expect(byUser[maria.id]).toEqual(at('2026-12-11T06:00:00Z'));
    expect(byUser[nikos.id]).toEqual(night);
  });

  test('offers: the fourth within seven days is not queued, and one older than seven days does not count', async () => {
    for (const d of ['2026-12-01T10:00:00Z', '2026-12-05T10:00:00Z', '2026-12-06T10:00:00Z']) {
      expect(await notify(testPool, [maria.id], { kind: 'offer', ...text }, at(d))).toBe(1);
    }
    // 7 December: three in the last seven days, so this one is dropped.
    expect(await notify(testPool, [maria.id], { kind: 'offer', ...text }, at('2026-12-07T10:00:00Z'))).toBe(0);
    // 9 December: the one from the 1st is now more than seven days old.
    expect(await notify(testPool, [maria.id], { kind: 'offer', ...text }, at('2026-12-09T10:00:00Z'))).toBe(1);
    // The cap is per person, and other kinds are not counted or capped.
    expect(await notify(testPool, [nikos.id], { kind: 'offer', ...text }, at('2026-12-09T10:00:00Z'))).toBe(1);
    expect(await notify(testPool, [maria.id], { kind: 'pet_shared', ...text }, at('2026-12-09T10:00:00Z'))).toBe(1);
  });

  test('an unknown kind is a programming error, not a silent send', async () => {
    await expect(notify(testPool, [maria.id], { kind: 'gossip', ...text }, day)).rejects.toThrow(/gossip/);
  });

  test("rolling back the caller's transaction leaves no row", async () => {
    const client = await testPool.connect();
    try {
      await client.query('BEGIN');
      await notify(client, [maria.id], { kind: 'pet_shared', ...text }, day);
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }
    expect(await rows()).toEqual([]);
  });

  test('nobody to notify queues nothing', async () => {
    expect(await notify(testPool, [], { kind: 'pet_shared', ...text }, day)).toBe(0);
  });
});
