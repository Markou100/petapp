import { todayInAthens } from '../src/http/dates';
import { addDays } from '../src/reminders/schedule';
import { addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let owner: TestUser;
let coOwner: TestUser;
let carer: TestUser;
let joiner: TestUser;
let rex: string;
const due = addDays(todayInAthens(), 1);

const queued = async (kind?: string) =>
  (await testPool.query('SELECT user_id, kind, title_el, title_en, body_el, body_en, data FROM push_outbox WHERE ($1::text IS NULL OR kind = $1) ORDER BY user_id', [kind ?? null])).rows;

beforeEach(async () => {
  await resetDatabase();
  owner = await newUser('owner@example.com');
  coOwner = await newUser('coowner@example.com');
  carer = await newUser('carer@example.com');
  joiner = await newUser('joiner@example.com');
  rex = await addPet(owner.id, 'Rex');
  await addMember(rex, coOwner.id, 'owner');
  await addMember(rex, carer.id, 'carer');
});

async function join(as: TestUser = joiner, role = 'carer') {
  const code = (await api().post(`/api/pets/${rex}/invitations`).set(owner.auth).send({ role })).body.code;
  return api().post('/api/invitations/accept').set(as.auth).send({ code });
}

test('accepting an invitation tells each owner, naming the person and the pet in both languages, and nobody else', async () => {
  await testPool.query("UPDATE users SET name = 'Nikos' WHERE id = $1", [joiner.id]);
  expect((await join()).status).toBe(200);
  const rows = await queued('pet_shared');
  expect(rows.map((r) => r.user_id).sort()).toEqual([owner.id, coOwner.id].sort());
  expect(rows[0].body_en).toBe('Nikos now shares Rex');
  expect(rows[0].body_el).toBe('Ο χρήστης Nikos μοιράζεται πλέον το κατοικίδιο Rex');
  expect(rows[0].title_en.length).toBeGreaterThan(0);
  expect(rows[0].data).toEqual({ pet_id: rex });
});

test('a person with no name is called "Someone", and their email never appears', async () => {
  await join();
  const rows = await queued('pet_shared');
  expect(rows[0].body_en).toBe('Someone now shares Rex');
  expect(rows[0].body_el).toBe('Κάποιος μοιράζεται πλέον το κατοικίδιο Rex');
  expect(JSON.stringify(rows)).not.toContain('joiner@example.com');
});

test('an invitation that is refused notifies nobody', async () => {
  const res = await api().post('/api/invitations/accept').set(joiner.auth).send({ code: 'AAAA-BBBB-CCCC' });
  expect(res.status).toBe(400);
  expect(await queued()).toEqual([]);
});

test('an owner who switched this kind off gets nothing', async () => {
  await api().put('/api/notification-settings').set(coOwner.auth).send({ kinds: { pet_shared: false } });
  await join();
  expect((await queued('pet_shared')).map((r) => r.user_id)).toEqual([owner.id]);
});

describe('a reminder marked done', () => {
  let reminder: string;

  beforeEach(async () => {
    reminder = (await api().post(`/api/pets/${rex}/reminders`).set(owner.auth).send({ type: 'custom', title: 'Walk', next_due_on: due, repeat_kind: 'daily' })).body.id;
    // Creating it told the others; start each test from an empty queue.
    await testPool.query('DELETE FROM push_outbox');
  });

  test("tells the pet's other members quietly, and not the one who did it", async () => {
    const res = await api().post(`/api/reminders/${reminder}/done`).set(carer.auth).send({ due_on: due });
    expect(res.status).toBe(200);
    const rows = await queued('reminders_changed');
    expect(rows.map((r) => r.user_id).sort()).toEqual([owner.id, coOwner.id].sort());
    expect(rows[0].data).toEqual({ pet_id: rex });
  });

  test('a second tap that changes nothing tells nobody', async () => {
    await api().post(`/api/reminders/${reminder}/done`).set(carer.auth).send({ due_on: due });
    await testPool.query('DELETE FROM push_outbox');
    const again = await api().post(`/api/reminders/${reminder}/done`).set(owner.auth).send({ due_on: due });
    expect(again.status).toBe(409);
    expect(await queued()).toEqual([]);
  });

  test('a removed member is not told', async () => {
    await api().delete(`/api/pets/${rex}/members/${carer.id}`).set(owner.auth);
    await api().post(`/api/reminders/${reminder}/done`).set(owner.auth).send({ due_on: due });
    expect((await queued('reminders_changed')).map((r) => r.user_id)).toEqual([coOwner.id]);
  });

  test('creating, changing or deleting a reminder also tells the other members quietly', async () => {
    await testPool.query('DELETE FROM push_outbox');
    await api().put(`/api/reminders/${reminder}`).set(owner.auth).send({ title: 'Long walk' });
    expect((await queued('reminders_changed')).map((r) => r.user_id).sort()).toEqual([coOwner.id, carer.id].sort());
    await testPool.query('DELETE FROM push_outbox');
    await api().delete(`/api/reminders/${reminder}`).set(owner.auth);
    expect((await queued('reminders_changed')).length).toBe(2);
    await testPool.query('DELETE FROM push_outbox');
    await api().post(`/api/pets/${rex}/reminders`).set(coOwner.auth).send({ type: 'custom', title: 'Brush', next_due_on: due });
    expect((await queued('reminders_changed')).map((r) => r.user_id).sort()).toEqual([owner.id, carer.id].sort());
  });

  test('a quiet refresh says nothing about the reminder itself', async () => {
    await api().post(`/api/reminders/${reminder}/done`).set(carer.auth).send({ due_on: due });
    const text = JSON.stringify(await queued('reminders_changed'));
    expect(text).not.toContain('Walk');
  });
});
