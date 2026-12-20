import fs from 'fs';
import os from 'os';
import path from 'path';
import { migrate } from '../src/db/migrate';
import { todayInAthens } from '../src/http/dates';
import { addDays } from '../src/reminders/schedule';
import { addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

const realDir = path.join(process.cwd(), 'migrations');
const today = todayInAthens();

describe('migration 006 keeps reminders for entries that already had a next-due date', () => {
  let rex: string;

  beforeAll(async () => {
    await testPool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    const before = fs.mkdtempSync(path.join(os.tmpdir(), 'petapp-before-006b-'));
    for (const file of fs.readdirSync(realDir).filter((f) => f < '006')) {
      fs.copyFileSync(path.join(realDir, file), path.join(before, file));
    }
    await migrate(testPool, before);
    rex = (await testPool.query("INSERT INTO pets (name, species) VALUES ('Rex', 'dog') RETURNING id")).rows[0].id;
    await testPool.query(
      `INSERT INTO timeline_entries (pet_id, type, entry_date, title, next_due_date) VALUES
       ($1, 'vaccination', CURRENT_DATE - 300, 'Rabies', CURRENT_DATE + 65),
       ($1, 'medication', CURRENT_DATE - 5, 'Antibiotic', CURRENT_DATE + 2),
       ($1, 'vaccination', CURRENT_DATE - 30, 'Recently due', CURRENT_DATE - 10),
       ($1, 'vaccination', CURRENT_DATE - 800, 'Long superseded', CURRENT_DATE - 435),
       ($1, 'vaccination', CURRENT_DATE - 10, 'No due date', NULL)`,
      [rex]
    );
    await migrate(testPool, realDir);
  });

  test('each entry with a coming or recently passed next-due date gets its linked reminder', async () => {
    const rows = (
      await testPool.query(
        `SELECT r.type, r.title, r.repeat_kind, r.next_due_on = e.next_due_date AS same_date, r.pet_id = e.pet_id AS same_pet
         FROM reminders r JOIN timeline_entries e ON e.id = r.source_entry_id ORDER BY r.title`
      )
    ).rows;
    expect(rows).toEqual([
      { type: 'medication', title: 'Antibiotic', repeat_kind: 'none', same_date: true, same_pet: true },
      { type: 'vaccination', title: 'Rabies', repeat_kind: 'none', same_date: true, same_pet: true },
      { type: 'vaccination', title: 'Recently due', repeat_kind: 'none', same_date: true, same_pet: true },
    ]);
  });

  test('a date that passed long ago, or no date, gets none', async () => {
    const titles = (await testPool.query('SELECT title FROM reminders')).rows.map((r) => r.title);
    expect(titles).not.toContain('Long superseded');
    expect(titles).not.toContain('No due date');
  });
});

describe('with live data', () => {
  let owner: TestUser;
  let carer: TestUser;
  let rex: string;

  const create = (body: object) => api().post(`/api/pets/${rex}/reminders`).set(owner.auth).send(body);
  const put = (id: string, body: object) => api().put(`/api/reminders/${id}`).set(owner.auth).send(body);
  const done = (id: string, dueOn: string, as: TestUser = owner) =>
    api().post(`/api/reminders/${id}/done`).set(as.auth).send({ due_on: dueOn });
  const stored = async (id: string) => (await testPool.query('SELECT * FROM reminders WHERE id = $1', [id])).rows[0];

  beforeEach(async () => {
    await resetDatabase();
    owner = await newUser('owner@example.com');
    carer = await newUser('carer@example.com');
    rex = await addPet(owner.id, 'Rex');
    await addMember(rex, carer.id, 'carer');
  });

  test('a monthly reminder keeps its day of the month through unrelated edits', async () => {
    // Started on the 31st; February was done and it now sits on the 28th.
    const id = (await create({ type: 'custom', title: 'Rent the kennel', next_due_on: addDays(today, 1), repeat_kind: 'monthly' })).body.id;
    await testPool.query("UPDATE reminders SET next_due_on = '2027-02-28', anchor_day = 31 WHERE id = $1", [id]);

    // The app saves the form again with the same date and repeat, changing only the notes.
    const res = await put(id, { notes: 'Bring the key', next_due_on: '2027-02-28', repeat_kind: 'monthly' });
    expect(res.status).toBe(200);
    expect((await stored(id)).anchor_day).toBe(31);

    await testPool.query("UPDATE reminders SET next_due_on = $2 WHERE id = $1", [id, addDays(today, -1)]);
    await testPool.query('UPDATE reminders SET anchor_day = 31 WHERE id = $1', [id]);
    const after = await done(id, addDays(today, -1));
    expect(after.status).toBe(200);
    expect(Number(after.body.next_due_on.slice(8, 10))).toBeGreaterThanOrEqual(28);
  });

  test('moving a monthly reminder to another day takes that day as its new anchor', async () => {
    const id = (await create({ type: 'custom', title: 'x', next_due_on: addDays(today, 1), repeat_kind: 'monthly' })).body.id;
    await put(id, { next_due_on: '2027-03-15' });
    expect((await stored(id)).anchor_day).toBe(15);
    await put(id, { repeat_kind: 'weekly' });
    expect((await stored(id)).anchor_day).toBeNull();
    await put(id, { repeat_kind: 'monthly' });
    expect((await stored(id)).anchor_day).toBe(15);
  });

  test('a reminder moved back to a date it was already done on can be done again', async () => {
    const due = addDays(today, 1);
    const id = (await create({ type: 'custom', title: 'Walk', next_due_on: due, repeat_kind: 'daily' })).body.id;
    expect((await done(id, due)).status).toBe(200);
    expect((await put(id, { next_due_on: due })).status).toBe(200);
    const again = await done(id, due);
    expect(again.status).toBe(200);
    expect(again.body.next_due_on).toBe(addDays(due, 1));
  });

  test("a linked reminder whose entry's date moves away and back can be done again", async () => {
    const due = addDays(today, 20);
    const entry = (await api().post(`/api/pets/${rex}/timeline`).set(owner.auth).send({ type: 'vaccination', entry_date: today, title: 'Rabies', next_due_date: due })).body;
    const reminder = (await api().get('/api/reminders').set(owner.auth)).body[0];
    expect((await done(reminder.id, due)).status).toBe(200);
    await api().put(`/api/timeline/${entry.id}`).set(owner.auth).send({ next_due_date: addDays(due, 5) });
    await api().put(`/api/timeline/${entry.id}`).set(owner.auth).send({ next_due_date: due });
    const again = await done(reminder.id, due);
    expect(again.status).toBe(200);
  });

  test('a bag that lasts one day: "new bag opened" moves the reminder on, every day', async () => {
    const created = await create({ type: 'food', title: 'Small tin', food_bag_grams: 300, food_daily_grams: 300, remind_days_before: 3 });
    expect(created.body.next_due_on).toBe(today);
    const first = await done(created.body.id, today);
    expect(first.status).toBe(200);
    expect(first.body.next_due_on > today).toBe(true);
    // A second tap for the same day is answered, not an error and not a second restart.
    const second = await done(created.body.id, today);
    expect(second.status).toBe(409);
    expect((await testPool.query('SELECT 1 FROM reminder_completions')).rows.length).toBe(1);
  });

  test.each([
    ['a negative number of days before', { type: 'food', title: 'Food', food_bag_grams: 2000, food_daily_grams: 100, remind_days_before: -1 }],
    ['a fractional number of days before', { type: 'food', title: 'Food', food_bag_grams: 2000, food_daily_grams: 100, remind_days_before: 1.5 }],
    ['a negative portion', { type: 'food', title: 'Food', food_bag_grams: 2000, food_daily_grams: -5 }],
    ['a negative repeat', { type: 'custom', title: 'x', next_due_on: today, repeat_kind: 'every_n_days', repeat_every: -3 }],
    ['true as a number', { type: 'food', title: 'Food', food_bag_grams: true, food_daily_grams: 100 }],
  ])('%s is refused with 400, never a server error', async (_label, body) => {
    const res = await create(body);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('validation_failed');
  });

  test('a change that sends only the notes leaves the date alone, even if someone marked it done meanwhile', async () => {
    const due = addDays(today, 1);
    const id = (await create({ type: 'custom', title: 'Walk', next_due_on: due, repeat_kind: 'daily' })).body.id;
    await done(id, due, carer);
    const res = await put(id, { notes: 'Take the long route' });
    expect(res.body.next_due_on).toBe(addDays(due, 1));
    expect(res.body.notes).toBe('Take the long route');
  });

  test('reminders of a pet marked as passed away leave the list, and return if that was a mistake', async () => {
    await create({ type: 'custom', title: 'Walk', next_due_on: addDays(today, 1) });
    await api().put(`/api/pets/${rex}`).set(owner.auth).send({ deceased_at: today });
    expect((await api().get('/api/reminders').set(owner.auth)).body).toEqual([]);
    expect((await api().get(`/api/reminders?pet_id=${rex}`).set(carer.auth)).body).toEqual([]);
    await api().put(`/api/pets/${rex}`).set(owner.auth).send({ deceased_at: null });
    expect((await api().get('/api/reminders').set(owner.auth)).body.length).toBe(1);
  });

  test('a reminder overdue by more than a year can still be changed, as long as its date is not sent back', async () => {
    const id = (await create({ type: 'custom', title: 'Old', next_due_on: addDays(today, 1) })).body.id;
    const longAgo = addDays(today, -500);
    await testPool.query('UPDATE reminders SET next_due_on = $2 WHERE id = $1', [id, longAgo]);
    expect((await put(id, { notes: 'Still relevant' })).status).toBe(200);
    // Sending the same stored date back is not a change and is accepted too.
    expect((await put(id, { next_due_on: longAgo, title: 'Old one' })).status).toBe(200);
    // Choosing a new date that far back is still refused.
    expect((await put(id, { next_due_on: addDays(today, -499) })).status).toBe(400);
    expect((await done(id, longAgo)).status).toBe(200);
  });

  test('a carer marking done writes only the fixed timeline line, on that pet, and cannot choose its content', async () => {
    const due = addDays(today, 1);
    const id = (await create({ type: 'medication', title: 'Heart pill', next_due_on: due })).body.id;
    const res = await api()
      .post(`/api/reminders/${id}/done`)
      .set(carer.auth)
      .send({ due_on: due, title: 'Injected', pet_id: '00000000-0000-4000-8000-000000000000', type: 'note', entry_date: '2020-01-01' });
    expect(res.status).toBe(200);
    const entries = (await testPool.query('SELECT pet_id, type, title, entry_date, created_by FROM timeline_entries')).rows;
    expect(entries).toEqual([{ pet_id: rex, type: 'medication', title: 'Heart pill', entry_date: today, created_by: carer.id }]);
  });
});
