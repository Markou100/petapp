import { todayInAthens } from '../src/http/dates';
import { addDays } from '../src/reminders/schedule';
import { addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let owner: TestUser;
let rex: string;
const today = todayInAthens();
const due = addDays(today, 30);

const addEntry = (body: object) => api().post(`/api/pets/${rex}/timeline`).set(owner.auth).send(body);
const reminders = async () => (await api().get('/api/reminders').set(owner.auth)).body;
const allReminders = async () => (await testPool.query('SELECT * FROM reminders')).rows;

beforeEach(async () => {
  await resetDatabase();
  owner = await newUser('owner@example.com');
  rex = await addPet(owner.id, 'Rex');
});

test('a vaccination with a next-due date gets one reminder on that date with its title', async () => {
  const entry = (await addEntry({ type: 'vaccination', entry_date: today, title: 'Rabies', next_due_date: due })).body;
  const list = await reminders();
  expect(list.length).toBe(1);
  expect(list[0]).toMatchObject({
    type: 'vaccination', title: 'Rabies', next_due_on: due, repeat_kind: 'none', linked: true,
    source_entry_id: entry.id, pet_id: rex, time_of_day: '09:00',
  });
});

test('a medication entry gets a medication reminder', async () => {
  await addEntry({ type: 'medication', entry_date: today, title: 'Antibiotic', next_due_date: addDays(today, 7) });
  expect((await reminders())[0]).toMatchObject({ type: 'medication', title: 'Antibiotic', next_due_on: addDays(today, 7) });
});

test('an entry without a next-due date has no reminder', async () => {
  await addEntry({ type: 'vaccination', entry_date: today, title: 'Rabies' });
  await addEntry({ type: 'note', entry_date: today, title: 'Note' });
  expect(await allReminders()).toEqual([]);
});

test('moving the next-due date moves the reminder; renaming the entry renames it; still one reminder', async () => {
  const entry = (await addEntry({ type: 'vaccination', entry_date: today, title: 'Rabies', next_due_date: due })).body;
  await api().put(`/api/timeline/${entry.id}`).set(owner.auth).send({ next_due_date: addDays(due, 10) });
  await api().put(`/api/timeline/${entry.id}`).set(owner.auth).send({ title: 'Rabies booster' });
  await api().put(`/api/timeline/${entry.id}`).set(owner.auth).send({ notes: 'unrelated change' });
  const list = await reminders();
  expect(list.length).toBe(1);
  expect(list[0]).toMatchObject({ title: 'Rabies booster', next_due_on: addDays(due, 10) });
  expect((await allReminders()).length).toBe(1);
});

test('adding a next-due date later creates the reminder', async () => {
  const entry = (await addEntry({ type: 'vaccination', entry_date: today, title: 'Rabies' })).body;
  await api().put(`/api/timeline/${entry.id}`).set(owner.auth).send({ next_due_date: due });
  expect((await reminders()).map((r: any) => r.next_due_on)).toEqual([due]);
});

test('clearing the next-due date deletes the reminder', async () => {
  const entry = (await addEntry({ type: 'vaccination', entry_date: today, title: 'Rabies', next_due_date: due })).body;
  await api().put(`/api/timeline/${entry.id}`).set(owner.auth).send({ next_due_date: null });
  expect(await allReminders()).toEqual([]);
});

test('deleting the entry deletes the reminder', async () => {
  const entry = (await addEntry({ type: 'vaccination', entry_date: today, title: 'Rabies', next_due_date: due })).body;
  await api().delete(`/api/timeline/${entry.id}`).set(owner.auth);
  expect(await allReminders()).toEqual([]);
});

test("a linked reminder's date, title and repeat cannot be changed directly, its time and notes can, and it cannot be deleted", async () => {
  await addEntry({ type: 'vaccination', entry_date: today, title: 'Rabies', next_due_date: due });
  const id = (await reminders())[0].id;
  for (const body of [{ title: 'Other' }, { next_due_on: addDays(due, 1) }, { repeat_kind: 'weekly' }]) {
    const res = await api().put(`/api/reminders/${id}`).set(owner.auth).send(body);
    expect(res.status).toBe(400);
  }
  const ok = await api().put(`/api/reminders/${id}`).set(owner.auth).send({ time_of_day: '18:00', notes: 'Bring the booklet' });
  expect(ok.body).toMatchObject({ time_of_day: '18:00', notes: 'Bring the booklet', title: 'Rabies', next_due_on: due });
  expect((await api().delete(`/api/reminders/${id}`).set(owner.auth)).status).toBe(400);
  expect((await allReminders()).length).toBe(1);
});

test('changing the entry keeps the time and notes set on its reminder', async () => {
  const entry = (await addEntry({ type: 'vaccination', entry_date: today, title: 'Rabies', next_due_date: due })).body;
  const id = (await reminders())[0].id;
  await api().put(`/api/reminders/${id}`).set(owner.auth).send({ time_of_day: '18:00', notes: 'Bring the booklet' });
  await api().put(`/api/timeline/${entry.id}`).set(owner.auth).send({ next_due_date: addDays(due, 3) });
  expect((await reminders())[0]).toMatchObject({ time_of_day: '18:00', notes: 'Bring the booklet', next_due_on: addDays(due, 3) });
});

test('marking a linked reminder done creates no timeline entry and takes it off the list', async () => {
  await addEntry({ type: 'vaccination', entry_date: today, title: 'Rabies', next_due_date: due });
  const reminder = (await reminders())[0];
  const res = await api().post(`/api/reminders/${reminder.id}/done`).set(owner.auth).send({ due_on: due });
  expect(res.status).toBe(200);
  expect(res.body.next_due_on).toBeNull();
  expect((await testPool.query('SELECT 1 FROM timeline_entries')).rows.length).toBe(1);
  expect(await reminders()).toEqual([]);
});

test('editing the entry after its reminder was done does not bring the reminder back, unless the date moves', async () => {
  const entry = (await addEntry({ type: 'vaccination', entry_date: today, title: 'Rabies', next_due_date: due })).body;
  const reminder = (await reminders())[0];
  await api().post(`/api/reminders/${reminder.id}/done`).set(owner.auth).send({ due_on: due });
  await api().put(`/api/timeline/${entry.id}`).set(owner.auth).send({ notes: 'typo fixed' });
  expect(await reminders()).toEqual([]);
  await api().put(`/api/timeline/${entry.id}`).set(owner.auth).send({ next_due_date: addDays(due, 365) });
  expect((await reminders()).map((r: any) => r.next_due_on)).toEqual([addDays(due, 365)]);
});

test('a next-due date already in the past still makes a reminder, shown as overdue', async () => {
  await addEntry({ type: 'vaccination', entry_date: addDays(today, -400), title: 'Old shot', next_due_date: addDays(today, -35) });
  expect((await reminders()).map((r: any) => r.next_due_on)).toEqual([addDays(today, -35)]);
});
