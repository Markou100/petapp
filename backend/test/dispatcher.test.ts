import { dispatchDue, Sender } from '../src/push/dispatcher';
import { notify } from '../src/push/notify';
import { api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let maria: TestUser;
const now = new Date('2026-12-10T10:00:00Z');
const later = (minutes: number) => new Date(now.getTime() + minutes * 60000);
const text = { title: { el: 'Τίτλος', en: 'Title' }, body: { el: 'Κείμενο', en: 'Body' } };
const outbox = async () => (await testPool.query('SELECT * FROM push_outbox ORDER BY created_at')).rows;
const addDevice = (user: TestUser, token: string, locale = 'el', platform = 'android') =>
  api().post('/api/devices').set(user.auth).send({ token, platform, locale });

// Records what it was asked to send; answers per token as told.
function fakeSender(behaviour: Record<string, 'sent' | 'unregistered' | 'fail'> = {}) {
  const calls: Array<{ token: string; locale: string; kind: string }> = [];
  const sender: Sender = async (device, row) => {
    calls.push({ token: device.token, locale: device.locale, kind: row.kind });
    const outcome = behaviour[device.token] ?? 'sent';
    if (outcome === 'fail') throw new Error('upstream unavailable');
    return outcome;
  };
  return { sender, calls };
}

beforeEach(async () => {
  await resetDatabase();
  maria = await newUser('maria@example.com');
});

test("a due row is sent to every device of its user, in each device's language, and marked sent", async () => {
  await addDevice(maria, 'phone', 'el');
  await addDevice(maria, 'tablet', 'en', 'ios');
  await notify(testPool, [maria.id], { kind: 'pet_shared', ...text }, now);
  const { sender, calls } = fakeSender();
  const result = await dispatchDue(testPool, sender, now);
  expect(result).toEqual({ sent: 1, retried: 0, failed: 0 });
  expect(calls.map((c) => `${c.token}:${c.locale}`).sort()).toEqual(['phone:el', 'tablet:en']);
  const [row] = await outbox();
  expect(row.sent_at).toBeInstanceOf(Date);
  expect(row.failed_at).toBeNull();
});

test('a row not yet due is left alone, and sent once its time comes', async () => {
  await addDevice(maria, 'phone');
  await notify(testPool, [maria.id], { kind: 'pet_shared', ...text }, new Date('2026-12-10T21:30:00Z')); // held until 06:00 UTC
  const { sender, calls } = fakeSender();
  expect((await dispatchDue(testPool, sender, new Date('2026-12-11T05:59:00Z'))).sent).toBe(0);
  expect(calls).toEqual([]);
  expect((await dispatchDue(testPool, sender, new Date('2026-12-11T06:00:00Z'))).sent).toBe(1);
});

test('a user with no devices: the row is marked sent and nothing is called', async () => {
  await notify(testPool, [maria.id], { kind: 'pet_shared', ...text }, now);
  const { sender, calls } = fakeSender();
  expect((await dispatchDue(testPool, sender, now)).sent).toBe(1);
  expect(calls).toEqual([]);
  expect((await outbox())[0].sent_at).not.toBeNull();
});

test('a dead token is removed and the row still counts as sent to the others', async () => {
  await addDevice(maria, 'phone');
  await addDevice(maria, 'old-phone');
  await notify(testPool, [maria.id], { kind: 'pet_shared', ...text }, now);
  const { sender } = fakeSender({ 'old-phone': 'unregistered' });
  expect((await dispatchDue(testPool, sender, now)).sent).toBe(1);
  expect((await testPool.query('SELECT token FROM devices')).rows).toEqual([{ token: 'phone' }]);
});

test('a failure retries after 1, then 5, then 25 minutes, then gives up', async () => {
  await addDevice(maria, 'phone');
  await notify(testPool, [maria.id], { kind: 'pet_shared', ...text }, now);
  const { sender, calls } = fakeSender({ phone: 'fail' });

  expect(await dispatchDue(testPool, sender, now)).toEqual({ sent: 0, retried: 1, failed: 0 });
  let [row] = await outbox();
  expect(row.attempts).toBe(1);
  expect(row.send_after).toEqual(later(1));
  expect(row.last_error).toContain('upstream unavailable');

  // Not before its new time.
  expect((await dispatchDue(testPool, sender, later(0.5))).retried).toBe(0);

  await dispatchDue(testPool, sender, later(1));
  expect((await outbox())[0].send_after).toEqual(later(6));
  await dispatchDue(testPool, sender, later(6));
  expect((await outbox())[0].send_after).toEqual(later(31));

  expect(await dispatchDue(testPool, sender, later(31))).toEqual({ sent: 0, retried: 0, failed: 1 });
  [row] = await outbox();
  expect(row.attempts).toBe(4);
  expect(row.failed_at).toBeInstanceOf(Date);
  expect(row.sent_at).toBeNull();

  // Given up: never tried again.
  const before = calls.length;
  await dispatchDue(testPool, sender, later(600));
  expect(calls.length).toBe(before);
});

test('on a retry, a device that already received it is not sent it again', async () => {
  await addDevice(maria, 'phone');
  await addDevice(maria, 'tablet');
  await notify(testPool, [maria.id], { kind: 'pet_shared', ...text }, now);
  const first = fakeSender({ tablet: 'fail' });
  expect((await dispatchDue(testPool, first.sender, now)).retried).toBe(1);
  expect(first.calls.map((c) => c.token).sort()).toEqual(['phone', 'tablet']);

  const second = fakeSender();
  expect((await dispatchDue(testPool, second.sender, later(1))).sent).toBe(1);
  expect(second.calls.map((c) => c.token)).toEqual(['tablet']);
});

test('two dispatchers running at once never send the same row twice', async () => {
  await addDevice(maria, 'phone');
  for (let i = 0; i < 5; i++) await notify(testPool, [maria.id], { kind: 'pet_shared', ...text }, now);
  const { sender, calls } = fakeSender();
  const slow: Sender = async (device, row) => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    return sender(device, row);
  };
  const results = await Promise.all([dispatchDue(testPool, slow, now), dispatchDue(testPool, slow, now)]);
  expect(results[0].sent + results[1].sent).toBe(5);
  expect(calls.length).toBe(5);
});

test('with Firebase not configured, rows are marked sent with the reason and nothing fails', async () => {
  await addDevice(maria, 'phone');
  await notify(testPool, [maria.id], { kind: 'pet_shared', ...text }, now);
  expect(await dispatchDue(testPool, null, now)).toEqual({ sent: 1, retried: 0, failed: 0 });
  const [row] = await outbox();
  expect(row.sent_at).not.toBeNull();
  expect(row.last_error).toBe('not configured');
});

test('at most 100 rows are taken in one pass', async () => {
  await testPool.query(
    `INSERT INTO push_outbox (user_id, kind, title_el, title_en, body_el, body_en, send_after)
     SELECT $1, 'pet_shared', 'a', 'a', 'b', 'b', $2 FROM generate_series(1, 130)`,
    [maria.id, now]
  );
  const { sender } = fakeSender();
  expect((await dispatchDue(testPool, sender, now)).sent).toBe(100);
  expect((await dispatchDue(testPool, sender, now)).sent).toBe(30);
});

test('a notification queued for someone whose account is then deleted is never sent', async () => {
  await addDevice(maria, 'phone');
  await notify(testPool, [maria.id], { kind: 'pet_shared', ...text }, now);
  await testPool.query('DELETE FROM users WHERE id = $1', [maria.id]);
  const { sender, calls } = fakeSender();
  await dispatchDue(testPool, sender, now);
  expect(calls).toEqual([]);
});
