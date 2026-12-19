import { todayInAthens } from '../src/http/dates';
import { addDays } from '../src/reminders/schedule';
import { addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let owner: TestUser;
let carer: TestUser;
let stranger: TestUser;
let rex: string;
const today = todayInAthens();

const create = (body: object, as: TestUser = owner, pet: string = rex) =>
  api().post(`/api/pets/${pet}/reminders`).set(as.auth).send(body);
const list = (as: TestUser = owner, query = '') => api().get(`/api/reminders${query}`).set(as.auth);
const done = (id: string, dueOn: string, as: TestUser = owner) =>
  api().post(`/api/reminders/${id}/done`).set(as.auth).send({ due_on: dueOn });
const base = { type: 'custom', title: 'Brush teeth', next_due_on: addDays(today, 2) };

beforeEach(async () => {
  await resetDatabase();
  owner = await newUser('owner@example.com');
  carer = await newUser('carer@example.com');
  stranger = await newUser('stranger@example.com');
  rex = await addPet(owner.id, 'Rex');
  await addMember(rex, carer.id, 'carer');
});

test('an owner creates one of each type and lists them soonest first with the pet name', async () => {
  const bodies = [
    { type: 'medication', title: 'Heart pill', next_due_on: addDays(today, 1), time_of_day: '08:30', repeat_kind: 'daily' },
    { type: 'flea_tick', title: 'Flea drops', next_due_on: addDays(today, 5), repeat_kind: 'monthly' },
    { type: 'deworming', title: 'Deworming', next_due_on: addDays(today, 9), repeat_kind: 'every_n_days', repeat_every: 90 },
    { type: 'grooming', title: 'Groomer', next_due_on: addDays(today, 3), repeat_kind: 'weekly' },
    { type: 'vaccination', title: 'Rabies booster', next_due_on: addDays(today, 30) },
    { type: 'custom', title: 'Nail trim', next_due_on: addDays(today, 2), notes: 'Front paws' },
    { type: 'food', title: 'Dry food', food_bag_grams: 2000, food_daily_grams: 150, remind_days_before: 3 },
  ];
  for (const body of bodies) {
    const res = await create(body);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ type: body.type, title: body.title, pet_id: rex });
  }
  const got = await list();
  expect(got.status).toBe(200);
  const dates = got.body.map((r: any) => r.next_due_on);
  expect(dates).toEqual([...dates].sort());
  expect(got.body.length).toBe(7);
  expect(got.body[0]).toMatchObject({ title: 'Heart pill', pet_name: 'Rex', role: 'owner', time_of_day: '08:30', repeat_kind: 'daily' });
  const food = got.body.find((r: any) => r.type === 'food');
  expect(food).toMatchObject({ food_started_on: today, runs_out_on: addDays(today, 13), next_due_on: addDays(today, 10), repeat_kind: 'none' });
  expect(got.body.find((r: any) => r.title === 'Nail trim')).toMatchObject({ time_of_day: '09:00', notes: 'Front paws', runs_out_on: null });
});

test('a carer lists and marks done but cannot create, change or delete', async () => {
  const id = (await create({ ...base, repeat_kind: 'daily' })).body.id;
  const seen = await list(carer);
  expect(seen.body.map((r: any) => r.title)).toEqual(['Brush teeth']);
  expect(seen.body[0].role).toBe('carer');
  for (const call of [
    create(base, carer),
    api().put(`/api/reminders/${id}`).set(carer.auth).send({ title: 'Changed' }),
    api().delete(`/api/reminders/${id}`).set(carer.auth),
  ]) {
    expect((await call).status).toBe(403);
  }
  const marked = await done(id, base.next_due_on, carer);
  expect(marked.status).toBe(200);
  const completion = (await testPool.query('SELECT done_by, due_on FROM reminder_completions')).rows;
  expect(completion).toEqual([{ done_by: carer.id, due_on: base.next_due_on }]);
});

test('a stranger gets 404 on every route and sees nothing in the list', async () => {
  const id = (await create(base)).body.id;
  expect((await list(stranger)).body).toEqual([]);
  expect((await list(stranger, `?pet_id=${rex}`)).status).toBe(404);
  for (const call of [
    create(base, stranger),
    api().put(`/api/reminders/${id}`).set(stranger.auth).send({ title: 'Hacked' }),
    api().delete(`/api/reminders/${id}`).set(stranger.auth),
    done(id, base.next_due_on, stranger),
  ]) {
    expect((await call).status).toBe(404);
  }
  expect((await list()).body[0].title).toBe('Brush teeth');
});

test.each([
  ['an unknown type', { ...base, type: 'party' }],
  ['no title', { ...base, title: '  ' }],
  ['a title that is a list', { ...base, title: ['x'] }],
  ['no date', { type: 'custom', title: 'x' }],
  ['an impossible date', { ...base, next_due_on: '2027-02-31' }],
  ['a date more than five years away', { ...base, next_due_on: addDays(today, 365 * 5 + 30) }],
  ['a date more than a year ago', { ...base, next_due_on: addDays(today, -400) }],
  ['an unknown repeat', { ...base, repeat_kind: 'hourly' }],
  ['repeat every 0 days', { ...base, repeat_kind: 'every_n_days', repeat_every: 0 }],
  ['repeat every 400 days', { ...base, repeat_kind: 'every_n_days', repeat_every: 400 }],
  ['every-n-days without a number', { ...base, repeat_kind: 'every_n_days' }],
  ['a number of days on a weekly reminder', { ...base, repeat_kind: 'weekly', repeat_every: 3 }],
  ['a time of 25:00', { ...base, time_of_day: '25:00' }],
  ['a time that is not a time', { ...base, time_of_day: 'noon' }],
  ['food with a zero portion', { type: 'food', title: 'Food', food_bag_grams: 2000, food_daily_grams: 0 }],
  ['food with a portion above the bag', { type: 'food', title: 'Food', food_bag_grams: 100, food_daily_grams: 200 }],
  ['food with a bag over 100 kg', { type: 'food', title: 'Food', food_bag_grams: 100001, food_daily_grams: 200 }],
  ['food without a bag size', { type: 'food', title: 'Food', food_daily_grams: 200 }],
  ['food started in the future', { type: 'food', title: 'Food', food_bag_grams: 2000, food_daily_grams: 100, food_started_on: addDays(today, 3) }],
  ['food that repeats', { type: 'food', title: 'Food', food_bag_grams: 2000, food_daily_grams: 100, repeat_kind: 'daily' }],
  ['food numbers on another type', { ...base, food_bag_grams: 2000, food_daily_grams: 100 }],
  ['remind 99 days before', { type: 'food', title: 'Food', food_bag_grams: 2000, food_daily_grams: 100, remind_days_before: 99 }],
  ['notes of 3000 characters', { ...base, notes: 'a'.repeat(3000) }],
])('%s is refused', async (_label, body) => {
  const res = await create(body);
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('validation_failed');
  expect((await testPool.query('SELECT 1 FROM reminders')).rows.length).toBe(0);
});

test('done on a repeating reminder moves the date and records who did it', async () => {
  const due = addDays(today, -3);
  const id = (await create({ ...base, next_due_on: due, repeat_kind: 'weekly' })).body.id;
  const res = await done(id, due);
  expect(res.status).toBe(200);
  expect(res.body.next_due_on).toBe(addDays(due, 7));
  expect((await testPool.query('SELECT done_by FROM reminder_completions')).rows).toEqual([{ done_by: owner.id }]);
});

test('a monthly reminder started on the 31st returns to the 31st', async () => {
  const id = (await create({ ...base, next_due_on: '2026-12-31', repeat_kind: 'monthly' })).body.id;
  const row = (await testPool.query('SELECT anchor_day FROM reminders WHERE id = $1', [id])).rows[0];
  expect(row.anchor_day).toBe(31);
});

test('done on a one-off reminder leaves it with no date and off the list', async () => {
  const id = (await create(base)).body.id;
  const res = await done(id, base.next_due_on);
  expect(res.body.next_due_on).toBeNull();
  expect((await list()).body).toEqual([]);
});

test('done with a stale date answers 409 already_done with the current reminder, and changes nothing', async () => {
  const id = (await create({ ...base, repeat_kind: 'daily' })).body.id;
  const first = await done(id, base.next_due_on);
  const again = await done(id, base.next_due_on);
  expect(again.status).toBe(409);
  expect(again.body.code).toBe('already_done');
  expect(again.body.reminder.next_due_on).toBe(first.body.next_due_on);
  expect((await testPool.query('SELECT 1 FROM reminder_completions')).rows.length).toBe(1);
  expect((await done(id, 'not-a-date')).status).toBe(400);
});

test('two people marking done at once produce one completion and one move', async () => {
  const id = (await create({ ...base, type: 'medication', title: 'Pill', repeat_kind: 'daily' })).body.id;
  const results = await Promise.all([done(id, base.next_due_on), done(id, base.next_due_on, carer)]);
  expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  expect((await testPool.query('SELECT 1 FROM reminder_completions')).rows.length).toBe(1);
  expect((await testPool.query("SELECT 1 FROM timeline_entries WHERE type = 'medication'")).rows.length).toBe(1);
  expect((await list()).body[0].next_due_on).toBe(addDays(base.next_due_on, 1));
});

test('done medication, flea and deworming add a medication entry dated today; a vaccination adds a vaccination', async () => {
  for (const [type, title] of [['medication', 'Heart pill'], ['flea_tick', 'Flea drops'], ['deworming', 'Deworming'], ['vaccination', 'Rabies']]) {
    const id = (await create({ ...base, type, title })).body.id;
    await done(id, base.next_due_on, carer);
  }
  const entries = (await testPool.query('SELECT type, title, entry_date, created_by FROM timeline_entries ORDER BY title')).rows;
  expect(entries).toEqual([
    { type: 'medication', title: 'Deworming', entry_date: today, created_by: carer.id },
    { type: 'medication', title: 'Flea drops', entry_date: today, created_by: carer.id },
    { type: 'medication', title: 'Heart pill', entry_date: today, created_by: carer.id },
    { type: 'vaccination', title: 'Rabies', entry_date: today, created_by: carer.id },
  ]);
  const linked = (await testPool.query('SELECT count(*)::int AS n FROM reminder_completions WHERE timeline_entry_id IS NOT NULL')).rows[0].n;
  expect(linked).toBe(4);
});

test('done grooming, food or a custom reminder adds nothing to the timeline', async () => {
  for (const type of ['grooming', 'custom']) {
    const id = (await create({ ...base, type })).body.id;
    await done(id, base.next_due_on);
  }
  expect((await testPool.query('SELECT 1 FROM timeline_entries')).rows.length).toBe(0);
});

test('food shows when it runs out, and done restarts it from today', async () => {
  const opened = addDays(today, -12);
  const created = await create({ type: 'food', title: 'Dry food', food_bag_grams: 2000, food_daily_grams: 150, food_started_on: opened });
  expect(created.body).toMatchObject({ runs_out_on: addDays(opened, 13), next_due_on: addDays(opened, 10) });

  const res = await done(created.body.id, created.body.next_due_on);
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ food_started_on: today, runs_out_on: addDays(today, 13), next_due_on: addDays(today, 10) });
  expect((await testPool.query('SELECT 1 FROM timeline_entries')).rows.length).toBe(0);
});

test("changing a food reminder's numbers recalculates its dates", async () => {
  const id = (await create({ type: 'food', title: 'Dry food', food_bag_grams: 2000, food_daily_grams: 100 })).body.id;
  const res = await api().put(`/api/reminders/${id}`).set(owner.auth).send({ food_daily_grams: 200, remind_days_before: 1 });
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ runs_out_on: addDays(today, 10), next_due_on: addDays(today, 9) });
  const bad = await api().put(`/api/reminders/${id}`).set(owner.auth).send({ food_daily_grams: 5000 });
  expect(bad.status).toBe(400);
});

test('changing a reminder keeps what was not sent; null clears notes; the type cannot change', async () => {
  const id = (await create({ ...base, notes: 'Detail', repeat_kind: 'weekly', time_of_day: '18:15' })).body.id;
  const res = await api().put(`/api/reminders/${id}`).set(owner.auth).send({ title: 'Renamed' });
  expect(res.body).toMatchObject({ title: 'Renamed', notes: 'Detail', repeat_kind: 'weekly', time_of_day: '18:15', next_due_on: base.next_due_on });
  expect((await api().put(`/api/reminders/${id}`).set(owner.auth).send({ notes: null })).body.notes).toBeNull();
  expect((await api().put(`/api/reminders/${id}`).set(owner.auth).send({ type: 'food' })).status).toBe(400);
  expect((await api().put(`/api/reminders/${id}`).set(owner.auth).send({ repeat_kind: 'every_n_days' })).status).toBe(400);
  const every = await api().put(`/api/reminders/${id}`).set(owner.auth).send({ repeat_kind: 'every_n_days', repeat_every: 14 });
  expect(every.body).toMatchObject({ repeat_kind: 'every_n_days', repeat_every: 14 });
  const back = await api().put(`/api/reminders/${id}`).set(owner.auth).send({ repeat_kind: 'none' });
  expect(back.body).toMatchObject({ repeat_kind: 'none', repeat_every: null });
});

test('deleting a reminder removes it and its completions', async () => {
  const id = (await create({ ...base, repeat_kind: 'daily' })).body.id;
  await done(id, base.next_due_on);
  expect((await api().delete(`/api/reminders/${id}`).set(owner.auth)).status).toBe(204);
  expect((await testPool.query('SELECT 1 FROM reminders')).rows.length).toBe(0);
  expect((await testPool.query('SELECT 1 FROM reminder_completions')).rows.length).toBe(0);
});

test('the list can be limited to one pet, and only shows pets the caller shares', async () => {
  const bella = await addPet(owner.id, 'Bella');
  await create(base);
  await create({ ...base, title: 'Bella walk' }, owner, bella);
  const theirs = await addPet(stranger.id, 'Luna');
  await create({ ...base, title: 'Private' }, stranger, theirs);

  expect((await list()).body.map((r: any) => r.title).sort()).toEqual(['Bella walk', 'Brush teeth']);
  expect((await list(owner, `?pet_id=${bella}`)).body.map((r: any) => r.title)).toEqual(['Bella walk']);
  expect((await list(carer)).body.map((r: any) => r.title)).toEqual(['Brush teeth']);
  expect((await list(owner, '?pet_id=nonsense')).status).toBe(400);
});

test("a removed member no longer sees the pet's reminders or can mark them done", async () => {
  const id = (await create(base)).body.id;
  await api().delete(`/api/pets/${rex}/members/${carer.id}`).set(owner.auth);
  expect((await list(carer)).body).toEqual([]);
  expect((await done(id, base.next_due_on, carer)).status).toBe(404);
});

test('account export carries the reminders of owned pets, and none of a pet only shared with me', async () => {
  await create(base);
  const mine = await api().get('/api/users/me/export').set(owner.auth);
  expect(mine.body.pets[0].reminders.map((r: any) => r.title)).toEqual(['Brush teeth']);
  const shared = await api().get('/api/users/me/export').set(carer.auth);
  expect(JSON.stringify(shared.body)).not.toContain('Brush teeth');
});

test('the old due-vaccinations address is gone', async () => {
  expect((await api().get('/api/reminders/due-vaccinations').set(owner.auth)).status).toBe(404);
});
