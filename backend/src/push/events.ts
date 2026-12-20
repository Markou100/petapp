import { notify } from './notify';

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

// Quietly tells everyone else who shares the pet that its reminders changed, so their
// phones refresh and reschedule. It says which pet and nothing about the reminder.
export async function tellOthersRemindersChanged(db: Queryable, petId: string, actorId: string): Promise<void> {
  const others = await db.query('SELECT user_id FROM pet_members WHERE pet_id = $1 AND user_id <> $2', [petId, actorId]);
  await notify(db, others.rows.map((o) => o.user_id), {
    kind: 'reminders_changed',
    title: { el: '', en: '' },
    body: { el: '', en: '' },
    data: { pet_id: petId },
  });
}
