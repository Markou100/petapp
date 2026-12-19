import { addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let owner: TestUser;
let carer: TestUser;
let stranger: TestUser;
let rex: string;

beforeEach(async () => {
  await resetDatabase();
  owner = await newUser('owner@example.com');
  carer = await newUser('carer@example.com');
  stranger = await newUser('stranger@example.com');
  rex = await addPet(owner.id, 'Rex');
  await addMember(rex, carer.id, 'carer');
});

const full = {
  name: 'Luna',
  species: 'rabbit',
  breed: 'Holland Lop',
  sex: 'female',
  colour: 'white and grey',
  neutered: true,
  date_of_birth: '2023-05-01',
  weight_kg: 1.8,
  microchip: '900123456789012',
  notes: 'Shy with strangers',
};

test('creating a pet makes the creator its owner', async () => {
  const res = await api().post('/api/pets').set(owner.auth).send({ name: 'Luna', species: 'cat' });
  expect(res.status).toBe(201);
  expect(res.body.role).toBe('owner');
  const members = (await testPool.query('SELECT user_id, role FROM pet_members WHERE pet_id = $1', [res.body.id])).rows;
  expect(members).toEqual([{ user_id: owner.id, role: 'owner' }]);
});

test('all new fields round-trip', async () => {
  const created = await api().post('/api/pets').set(owner.auth).send(full);
  expect(created.status).toBe(201);
  const got = await api().get(`/api/pets/${created.body.id}`).set(owner.auth);
  expect(got.body).toMatchObject({
    name: 'Luna', species: 'rabbit', breed: 'Holland Lop', sex: 'female', colour: 'white and grey',
    neutered: true, microchip: '900123456789012', notes: 'Shy with strangers', deceased_at: null, photo_url: null,
  });
  expect(got.body.date_of_birth).toBe('2023-05-01');
  expect(Number(got.body.weight_kg)).toBe(1.8);
});

test.each([
  ['an unknown species', { species: 'dragon' }],
  ['a 14-digit microchip', { microchip: '90012345678901' }],
  ['a microchip with letters', { microchip: '90012345678901X' }],
  ['an unknown sex', { sex: 'other' }],
  ['a death date in the future', { deceased_at: '2999-01-01' }],
  ['a neutered value that is not yes or no', { neutered: 'maybe' }],
  ['a name that is a list', { name: ['x'] }],
])('%s is refused', async (_label, patch) => {
  const res = await api().post('/api/pets').set(owner.auth).send({ ...full, microchip: undefined, ...patch });
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('validation_failed');
});

test('a duplicate microchip is refused', async () => {
  await api().post('/api/pets').set(owner.auth).send(full);
  const res = await api().post('/api/pets').set(stranger.auth).send({ ...full, name: 'Other' });
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('validation_failed');
});

test('PUT changes only what is sent, and null clears an optional field', async () => {
  const created = await api().post('/api/pets').set(owner.auth).send(full);
  const id = created.body.id;
  const res = await api().put(`/api/pets/${id}`).set(owner.auth).send({ colour: null, microchip: null, name: 'Luna B' });
  expect(res.status).toBe(200);
  expect(res.body).toMatchObject({ name: 'Luna B', colour: null, microchip: null, breed: 'Holland Lop', sex: 'female' });
});

test('a pet can be marked as passed away and stays readable', async () => {
  const res = await api().put(`/api/pets/${rex}`).set(owner.auth).send({ deceased_at: '2026-11-30' });
  expect(res.status).toBe(200);
  expect(res.body.deceased_at).toBe('2026-11-30');
  expect((await api().get(`/api/pets/${rex}`).set(owner.auth)).status).toBe(200);
});

test('a stranger gets 404 on the pet and on its records', async () => {
  for (const call of [
    api().get(`/api/pets/${rex}`),
    api().put(`/api/pets/${rex}`).send({ name: 'Mine now' }),
    api().delete(`/api/pets/${rex}`),
    api().get(`/api/medical/pets/${rex}/vaccinations`),
    api().get(`/api/medical/pets/${rex}/history`),
    api().post(`/api/medical/pets/${rex}/vaccinations`).send({ vaccine_name: 'X', date_administered: '2026-01-01' }),
    api().post(`/api/medical/pets/${rex}/history`).send({ date: '2026-01-01', description: 'X' }),
  ]) {
    const res = await call.set(stranger.auth);
    expect(res.status).toBe(404);
    expect(res.body.code).toBe('not_found');
  }
  expect((await testPool.query('SELECT name FROM pets WHERE id = $1', [rex])).rows[0].name).toBe('Rex');
});

test('a carer can read the pet but not change or delete it', async () => {
  const got = await api().get(`/api/pets/${rex}`).set(carer.auth);
  expect(got.status).toBe(200);
  expect(got.body.role).toBe('carer');
  for (const call of [api().put(`/api/pets/${rex}`).send({ name: 'Changed' }), api().delete(`/api/pets/${rex}`)]) {
    const res = await call.set(carer.auth);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('forbidden');
  }
  expect((await testPool.query('SELECT name FROM pets WHERE id = $1', [rex])).rows[0].name).toBe('Rex');
});

describe('records', () => {
  let vaccination: string;
  let entry: string;

  beforeEach(async () => {
    vaccination = (
      await api().post(`/api/medical/pets/${rex}/vaccinations`).set(owner.auth).send({ vaccine_name: 'Rabies', date_administered: '2026-01-10' })
    ).body.id;
    entry = (
      await api().post(`/api/medical/pets/${rex}/history`).set(owner.auth).send({ date: '2026-02-01', description: 'Check-up' })
    ).body.id;
    expect(vaccination).toBeDefined();
    expect(entry).toBeDefined();
  });

  test('a carer can read records but not create, change or delete them', async () => {
    expect((await api().get(`/api/medical/pets/${rex}/vaccinations`).set(carer.auth)).body.length).toBe(1);
    expect((await api().get(`/api/medical/pets/${rex}/history`).set(carer.auth)).body.length).toBe(1);
    for (const call of [
      api().post(`/api/medical/pets/${rex}/vaccinations`).send({ vaccine_name: 'X', date_administered: '2026-01-01' }),
      api().post(`/api/medical/pets/${rex}/history`).send({ date: '2026-01-01', description: 'X' }),
      api().put(`/api/medical/vaccinations/${vaccination}`).send({ vaccine_name: 'Changed' }),
      api().delete(`/api/medical/vaccinations/${vaccination}`),
      api().delete(`/api/medical/history/${entry}`),
    ]) {
      expect((await call.set(carer.auth)).status).toBe(403);
    }
  });

  test('a stranger cannot change or delete a record by its id, and it is unchanged', async () => {
    for (const call of [
      api().put(`/api/medical/vaccinations/${vaccination}`).send({ vaccine_name: 'Hacked' }),
      api().delete(`/api/medical/vaccinations/${vaccination}`),
      api().delete(`/api/medical/history/${entry}`),
    ]) {
      expect((await call.set(stranger.auth)).status).toBe(404);
    }
    expect((await testPool.query('SELECT vaccine_name FROM vaccinations WHERE id = $1', [vaccination])).rows[0].vaccine_name).toBe('Rabies');
    expect((await testPool.query('SELECT 1 FROM medical_history WHERE id = $1', [entry])).rows.length).toBe(1);
  });

  test('the owner can change and delete records', async () => {
    const put = await api().put(`/api/medical/vaccinations/${vaccination}`).set(owner.auth).send({ vaccine_name: 'Rabies booster' });
    expect(put.body.vaccine_name).toBe('Rabies booster');
    expect((await api().delete(`/api/medical/vaccinations/${vaccination}`).set(owner.auth)).status).toBe(204);
    expect((await api().delete(`/api/medical/history/${entry}`).set(owner.auth)).status).toBe(204);
  });
});

test('GET /pets lists owned and shared pets with the role and member count, and nothing else', async () => {
  await addPet(stranger.id, 'Not mine');
  const mine = await addPet(carer.id, 'Bella');
  const res = await api().get('/api/pets').set(carer.auth);
  const byName = Object.fromEntries(res.body.map((p: any) => [p.name, p]));
  expect(Object.keys(byName).sort()).toEqual(['Bella', 'Rex']);
  expect(byName.Rex).toMatchObject({ role: 'carer', members_count: 2 });
  expect(byName.Bella).toMatchObject({ id: mine, role: 'owner', members_count: 1 });
});

test('a reminder for a pet the user cannot see is refused with 404', async () => {
  const res = await api().post('/api/reminders').set(stranger.auth).send({ title: 'Food', date: '2027-01-01', pet_id: rex });
  expect(res.status).toBe(404);
  const ok = await api().post('/api/reminders').set(carer.auth).send({ title: 'Walk', date: '2027-01-01', pet_id: rex });
  expect(ok.status).toBe(201);
});

test('due vaccinations cover shared pets', async () => {
  await api().post(`/api/medical/pets/${rex}/vaccinations`).set(owner.auth).send({ vaccine_name: 'Rabies', date_administered: '2025-01-10', next_due_date: '2026-01-10' });
  const res = await api().get('/api/reminders/due-vaccinations').set(carer.auth);
  expect(res.body.map((v: any) => v.vaccine_name)).toEqual(['Rabies']);
  expect((await api().get('/api/reminders/due-vaccinations').set(stranger.auth)).body).toEqual([]);
});
