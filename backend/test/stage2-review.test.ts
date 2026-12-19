import fs from 'fs';
import path from 'path';
import { deleteAccount } from '../src/users/account';
import { addMember, addPet, api, newUser, PASSWORD, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

const uploads = process.env.UPLOADS_DIR!;
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

let owner: TestUser;
let second: TestUser;
let other: TestUser;
let rex: string;

const filesOnDisk = () => fs.readdirSync(uploads);
const ownersOf = async (pet: string) =>
  (await testPool.query("SELECT count(*)::int AS n FROM pet_members WHERE pet_id = $1 AND role = 'owner'", [pet])).rows[0].n;
const invite = (as: TestUser, role = 'owner') => api().post(`/api/pets/${rex}/invitations`).set(as.auth).send({ role });
const accept = (as: TestUser, code: string) => api().post('/api/invitations/accept').set(as.auth).send({ code });

beforeEach(async () => {
  await resetDatabase();
  for (const f of filesOnDisk()) fs.unlinkSync(path.join(uploads, f));
  owner = await newUser('owner@example.com');
  second = await newUser('second@example.com');
  other = await newUser('other@example.com');
  rex = await addPet(owner.id, 'Rex');
});

describe('an invitation is only as good as the person who made it', () => {
  test('a removed co-owner cannot get back in with a code they made earlier', async () => {
    await addMember(rex, second.id, 'owner');
    const saved = (await invite(second)).body.code;
    expect((await api().delete(`/api/pets/${rex}/members/${second.id}`).set(owner.auth)).status).toBe(204);

    const res = await accept(second, saved);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('invalid_invitation');
    expect((await api().get(`/api/pets/${rex}`).set(second.auth)).status).toBe(404);
    // Nor can they hand it to someone else.
    expect((await accept(other, saved)).body.code).toBe('invalid_invitation');
  });

  test('codes made by a co-owner who was demoted, left, or deleted their account stop working', async () => {
    await addMember(rex, second.id, 'owner');
    const whileOwner = (await invite(second, 'carer')).body.code;
    await api().put(`/api/pets/${rex}/members/${second.id}`).set(owner.auth).send({ role: 'carer' });
    expect((await accept(other, whileOwner)).body.code).toBe('invalid_invitation');

    await api().put(`/api/pets/${rex}/members/${second.id}`).set(owner.auth).send({ role: 'owner' });
    const beforeLeaving = (await invite(second, 'carer')).body.code;
    await api().post(`/api/pets/${rex}/members/leave`).set(second.auth);
    expect((await accept(other, beforeLeaving)).body.code).toBe('invalid_invitation');

    await addMember(rex, second.id, 'owner');
    const beforeDeleting = (await invite(second, 'carer')).body.code;
    await deleteAccount(testPool, second.id);
    expect((await accept(other, beforeDeleting)).body.code).toBe('invalid_invitation');
  });

  test('a code from a current owner still works', async () => {
    const code = (await invite(owner, 'carer')).body.code;
    expect((await accept(other, code)).status).toBe(200);
  });
});

describe('reminders after access to a pet ends', () => {
  test("a removed carer no longer sees the pet's name through their reminders, and the reminder is gone", async () => {
    await addMember(rex, second.id, 'carer');
    await api().post('/api/reminders').set(second.auth).send({ title: 'Walk Rex', date: '2027-01-01', pet_id: rex });
    await api().post('/api/reminders').set(second.auth).send({ title: 'Dentist', date: '2027-01-02' });
    expect((await api().get('/api/reminders').set(second.auth)).body.length).toBe(2);

    await api().delete(`/api/pets/${rex}/members/${second.id}`).set(owner.auth);

    const mine = (await api().get('/api/reminders').set(second.auth)).body;
    expect(mine.map((r: any) => r.title)).toEqual(['Dentist']);
    const exported = await api().get('/api/users/me/export').set(second.auth);
    expect(JSON.stringify(exported.body)).not.toContain('Walk Rex');
  });

  test('a reminder that points at a pet the person cannot see shows no pet name', async () => {
    // Possible in data from before sharing existed.
    await testPool.query("INSERT INTO reminders (user_id, pet_id, title, date) VALUES ($1, $2, 'Old', '2027-01-01')", [other.id, rex]);
    const list = (await api().get('/api/reminders').set(other.auth)).body;
    expect(JSON.stringify(list)).not.toContain('Rex');
  });
});

describe('simultaneous changes', () => {
  test('two co-owners deleting their accounts at the same moment do not leave an ownerless pet', async () => {
    await addMember(rex, second.id, 'owner');
    await Promise.all([deleteAccount(testPool, owner.id), deleteAccount(testPool, second.id)]);
    const pets = (await testPool.query('SELECT id FROM pets')).rows;
    for (const pet of pets) expect(await ownersOf(pet.id)).toBeGreaterThan(0);
    expect(pets.length).toBe(0);
  });

  test('simultaneous invitations cannot exceed ten open ones', async () => {
    for (let i = 0; i < 8; i++) await invite(owner, 'carer');
    const results = await Promise.all([1, 2, 3, 4, 5].map(() => invite(owner, 'carer')));
    expect(results.filter((r) => r.status === 201).length).toBe(2);
    const open = (await testPool.query('SELECT count(*)::int AS n FROM pet_invitations WHERE pet_id = $1', [rex])).rows[0].n;
    expect(open).toBe(10);
  });

  test('simultaneous photo uploads leave exactly one file', async () => {
    await Promise.all([1, 2, 3].map(() => api().post(`/api/pets/${rex}/photo`).set(owner.auth).attach('photo', PNG, 'p.png')));
    expect(filesOnDisk().length).toBe(1);
    expect((await testPool.query('SELECT count(*)::int AS n FROM files WHERE pet_id = $1', [rex])).rows[0].n).toBe(1);
  });

  test('two owners leaving at the same moment leave one of them as the owner', async () => {
    await addMember(rex, second.id, 'owner');
    const results = await Promise.all([owner, second].map((u) => api().post(`/api/pets/${rex}/members/leave`).set(u.auth)));
    expect(results.map((r) => r.status).sort()).toEqual([204, 400]);
    expect(await ownersOf(rex)).toBe(1);
  });
});

describe('files never outlive what they belong to', () => {
  test('an attachment sent with an impossible date is refused and leaves no file', async () => {
    const res = await api()
      .post(`/api/medical/pets/${rex}/history`)
      .set(owner.auth)
      .field('date', '2026-02-31')
      .field('description', 'X-ray')
      .attach('attachment', PNG, 'x.png');
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('validation_failed');
    expect(filesOnDisk()).toEqual([]);
    expect((await testPool.query('SELECT 1 FROM files')).rows.length).toBe(0);
  });

  test('impossible dates are refused everywhere a date is taken', async () => {
    const vaccination = await api().post(`/api/medical/pets/${rex}/vaccinations`).set(owner.auth).send({ vaccine_name: 'X', date_administered: '2026-13-01' });
    expect(vaccination.status).toBe(400);
    const pet = await api().put(`/api/pets/${rex}`).set(owner.auth).send({ date_of_birth: '2023-02-30' });
    expect(pet.status).toBe(400);
    const reminder = await api().post('/api/reminders').set(owner.auth).send({ title: 'X', date: '2027-04-31' });
    expect(reminder.status).toBe(400);
  });
});

describe('gaps in the earlier tests', () => {
  test('an eleventh person cannot join a pet that already has ten members', async () => {
    // Straight into the database: registering this many people would hit the sign-up limit.
    for (let i = 0; i < 9; i++) {
      const user = await testPool.query('INSERT INTO users (email) VALUES ($1) RETURNING id', [`member${i}@example.com`]);
      await addMember(rex, user.rows[0].id, 'carer');
    }
    const code = (await invite(owner, 'carer')).body.code;
    const res = await accept(other, code);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('validation_failed');
    expect((await api().get(`/api/pets/${rex}`).set(other.auth)).status).toBe(404);
  });

  test('a stranger and a carer cannot revoke a real invitation', async () => {
    const invitation = (await invite(owner, 'carer')).body;
    await addMember(rex, second.id, 'carer');
    expect((await api().delete(`/api/pets/${rex}/invitations/${invitation.id}`).set(other.auth)).status).toBe(404);
    expect((await api().delete(`/api/pets/${rex}/invitations/${invitation.id}`).set(second.auth)).status).toBe(403);
    expect((await accept(other, invitation.code)).status).toBe(200);
  });

  test('an invitation of another pet cannot be revoked through this pet', async () => {
    const bella = await addPet(other.id, 'Bella');
    const theirs = (await api().post(`/api/pets/${bella}/invitations`).set(other.auth).send({ role: 'carer' })).body;
    expect((await api().delete(`/api/pets/${rex}/invitations/${theirs.id}`).set(owner.auth)).status).toBe(404);
    expect((await accept(second, theirs.code)).status).toBe(200);
  });
});

test('deleting an account through the endpoint still needs the password', async () => {
  expect((await api().delete('/api/users/me').set(owner.auth).send({ password: 'wrong' })).status).toBe(401);
  expect((await api().delete('/api/users/me').set(owner.auth).send({ password: PASSWORD })).status).toBe(204);
});
