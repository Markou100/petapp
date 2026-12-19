import { can, petRole } from '../src/pets/access';
import { addMember, addPet, newUser } from './helpers';
import { resetDatabase, testPool } from './setup';

test('what each role may do', () => {
  expect(can('owner', 'view')).toBe(true);
  expect(can('owner', 'edit')).toBe(true);
  expect(can('owner', 'manage')).toBe(true);
  expect(can('carer', 'view')).toBe(true);
  expect(can('carer', 'edit')).toBe(false);
  expect(can('carer', 'manage')).toBe(false);
  for (const permission of ['view', 'edit', 'manage'] as const) {
    expect(can(null, permission)).toBe(false);
  }
});

test('petRole for an owner, a carer and a stranger', async () => {
  await resetDatabase();
  const owner = await newUser('owner@example.com');
  const carer = await newUser('carer@example.com');
  const stranger = await newUser('stranger@example.com');
  const pet = await addPet(owner.id, 'Rex');
  await addMember(pet, carer.id, 'carer');

  expect(await petRole(testPool, owner.id, pet)).toBe('owner');
  expect(await petRole(testPool, carer.id, pet)).toBe('carer');
  expect(await petRole(testPool, stranger.id, pet)).toBeNull();
  expect(await petRole(testPool, owner.id, '00000000-0000-4000-8000-000000000000')).toBeNull();
});
