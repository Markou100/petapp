import { addMember, addPet, api, newUser, TestUser } from './helpers';
import { resetDatabase, testPool } from './setup';

let owner: TestUser;
let friend: TestUser;
let stranger: TestUser;
let rex: string;

beforeEach(async () => {
  await resetDatabase();
  owner = await newUser('owner@example.com');
  friend = await newUser('friend@example.com');
  stranger = await newUser('stranger@example.com');
  rex = await addPet(owner.id, 'Rex');
});

async function invite(role: 'owner' | 'carer', as: TestUser = owner) {
  return api().post(`/api/pets/${rex}/invitations`).set(as.auth).send({ role });
}

const accept = (code: string, as: TestUser = friend) =>
  api().post('/api/invitations/accept').set(as.auth).send({ code });

test('an owner invites a carer who then sees the pet', async () => {
  const created = await invite('carer');
  expect(created.status).toBe(201);
  expect(created.body.code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);

  const joined = await accept(created.body.code);
  expect(joined.status).toBe(200);
  expect(joined.body).toMatchObject({ pet_id: rex, role: 'carer' });
  expect((await api().get(`/api/pets/${rex}`).set(friend.auth)).body.role).toBe('carer');
});

test('a second owner can do everything the first can, including inviting and deleting', async () => {
  await accept((await invite('owner')).body.code);
  expect((await api().put(`/api/pets/${rex}`).set(friend.auth).send({ name: 'Rex II' })).status).toBe(200);
  expect((await invite('carer', friend)).status).toBe(201);
  expect((await api().delete(`/api/pets/${rex}`).set(friend.auth)).status).toBe(204);
});

test('a carer cannot invite, list invitations, remove members or change roles', async () => {
  await addMember(rex, friend.id, 'carer');
  for (const call of [
    api().post(`/api/pets/${rex}/invitations`).send({ role: 'carer' }),
    api().get(`/api/pets/${rex}/invitations`),
    api().delete(`/api/pets/${rex}/members/${owner.id}`),
    api().put(`/api/pets/${rex}/members/${friend.id}`).send({ role: 'owner' }),
  ]) {
    const res = await call.set(friend.auth);
    expect(res.status).toBe(403);
  }
  expect((await testPool.query('SELECT role FROM pet_members WHERE pet_id = $1 AND user_id = $2', [rex, friend.id])).rows[0].role).toBe('carer');
});

test('a stranger gets 404 on every members and invitations route', async () => {
  for (const call of [
    api().get(`/api/pets/${rex}/members`),
    api().post(`/api/pets/${rex}/members/leave`),
    api().delete(`/api/pets/${rex}/members/${owner.id}`),
    api().put(`/api/pets/${rex}/members/${owner.id}`).send({ role: 'carer' }),
    api().get(`/api/pets/${rex}/invitations`),
    api().post(`/api/pets/${rex}/invitations`).send({ role: 'owner' }),
  ]) {
    expect((await call.set(stranger.auth)).status).toBe(404);
  }
});

test('a code works once', async () => {
  const code = (await invite('carer')).body.code;
  expect((await accept(code)).status).toBe(200);
  const again = await accept(code, stranger);
  expect(again.status).toBe(400);
  expect(again.body.code).toBe('invalid_invitation');
});

test('an expired code and a revoked code answer exactly like a wrong one', async () => {
  const wrong = await accept('AAAA-BBBB-CCCC');
  expect(wrong.status).toBe(400);
  expect(wrong.body.code).toBe('invalid_invitation');

  const expired = (await invite('carer')).body;
  await testPool.query("UPDATE pet_invitations SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = $1", [expired.id]);
  expect((await accept(expired.code)).body).toEqual(wrong.body);

  const revoked = (await invite('carer')).body;
  expect((await api().delete(`/api/pets/${rex}/invitations/${revoked.id}`).set(owner.auth)).status).toBe(204);
  expect((await accept(revoked.code)).body).toEqual(wrong.body);

  expect((await api().get(`/api/pets/${rex}`).set(friend.auth)).status).toBe(404);
});

test('a new invitation lasts 7 days', async () => {
  const created = (await invite('carer')).body;
  const days = (new Date(created.expires_at).getTime() - Date.now()) / 86400000;
  expect(days).toBeGreaterThan(6.9);
  expect(days).toBeLessThan(7.1);
});

test('codes are accepted in lower case and without dashes', async () => {
  const code: string = (await invite('carer')).body.code;
  const typed = ` ${code.replace(/-/g, '').toLowerCase()} `;
  expect((await accept(typed)).status).toBe(200);
});

test('the code is stored only as a hash, and the list never shows it', async () => {
  const code: string = (await invite('carer')).body.code;
  const row = (await testPool.query('SELECT code_hash FROM pet_invitations')).rows[0];
  expect(row.code_hash.length).toBe(64);
  expect(row.code_hash).not.toContain(code.replace(/-/g, ''));
  const list = await api().get(`/api/pets/${rex}/invitations`).set(owner.auth);
  expect(list.body.length).toBe(1);
  expect(JSON.stringify(list.body)).not.toContain(code);
  expect(list.body[0]).toMatchObject({ role: 'carer' });
});

test('an existing member accepting a code gets already_member and the code stays usable', async () => {
  const code = (await invite('carer')).body.code;
  const res = await accept(code, owner);
  expect(res.status).toBe(400);
  expect(res.body.code).toBe('already_member');
  expect((await accept(code)).status).toBe(200);
  expect((await testPool.query('SELECT role FROM pet_members WHERE user_id = $1', [owner.id])).rows[0].role).toBe('owner');
});

test('the 11th accept attempt in an hour is refused with 429', async () => {
  let last;
  for (let i = 0; i < 11; i++) last = await accept('AAAA-BBBB-CCCC');
  expect(last!.status).toBe(429);
  expect(last!.body.code).toBe('rate_limited');
  // Another person is not affected.
  expect((await accept('AAAA-BBBB-CCCC', stranger)).status).toBe(400);
});

test('the last owner cannot leave, be removed or be demoted', async () => {
  await addMember(rex, friend.id, 'carer');
  for (const call of [
    api().post(`/api/pets/${rex}/members/leave`),
    api().delete(`/api/pets/${rex}/members/${owner.id}`),
    api().put(`/api/pets/${rex}/members/${owner.id}`).send({ role: 'carer' }),
  ]) {
    const res = await call.set(owner.auth);
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('last_owner');
  }
  expect((await testPool.query("SELECT count(*)::int AS n FROM pet_members WHERE pet_id = $1 AND role = 'owner'", [rex])).rows[0].n).toBe(1);
});

test('with two owners, one can leave, and the other stays the owner', async () => {
  await addMember(rex, friend.id, 'owner');
  expect((await api().post(`/api/pets/${rex}/members/leave`).set(owner.auth)).status).toBe(204);
  expect((await api().get(`/api/pets/${rex}`).set(owner.auth)).status).toBe(404);
  expect((await api().get(`/api/pets/${rex}`).set(friend.auth)).body.role).toBe('owner');
  // Now the remaining owner is the last one.
  expect((await api().post(`/api/pets/${rex}/members/leave`).set(friend.auth)).body.code).toBe('last_owner');
});

test('a removed member loses access at once, and a carer can be made an owner', async () => {
  await addMember(rex, friend.id, 'carer');
  const promoted = await api().put(`/api/pets/${rex}/members/${friend.id}`).set(owner.auth).send({ role: 'owner' });
  expect(promoted.status).toBe(200);
  expect((await api().put(`/api/pets/${rex}`).set(friend.auth).send({ name: 'R' })).status).toBe(200);

  expect((await api().delete(`/api/pets/${rex}/members/${friend.id}`).set(owner.auth)).status).toBe(204);
  expect((await api().get(`/api/pets/${rex}`).set(friend.auth)).status).toBe(404);
});

test('carers see member names but not emails; owners see both', async () => {
  await addMember(rex, friend.id, 'carer');
  await testPool.query("UPDATE users SET name = 'Maria' WHERE id = $1", [owner.id]);
  const asCarer = await api().get(`/api/pets/${rex}/members`).set(friend.auth);
  expect(asCarer.status).toBe(200);
  expect(asCarer.body.length).toBe(2);
  expect(JSON.stringify(asCarer.body)).not.toContain('owner@example.com');
  expect(asCarer.body.find((m: any) => m.user_id === owner.id)).toMatchObject({ name: 'Maria', role: 'owner' });

  const asOwner = await api().get(`/api/pets/${rex}/members`).set(owner.auth);
  expect(asOwner.body.find((m: any) => m.user_id === friend.id).email).toBe('friend@example.com');
});

test('a pet takes at most 10 members and 10 open invitations', async () => {
  for (let i = 0; i < 10; i++) expect((await invite('carer')).status).toBe(201);
  const eleventh = await invite('carer');
  expect(eleventh.status).toBe(400);
  expect(eleventh.body.code).toBe('validation_failed');
});

test('an invalid role is refused', async () => {
  const res = await api().post(`/api/pets/${rex}/invitations`).set(owner.auth).send({ role: 'admin' });
  expect(res.status).toBe(400);
});
