import { PoolClient } from 'pg';

const REMINDER_TYPE: Record<string, string> = { vaccination: 'vaccination', medication: 'medication' };

interface Entry {
  id: string;
  pet_id: string;
  type: string;
  title: string | null;
  next_due_date: string | null;
  created_by?: string | null;
}

// Keeps the one reminder that follows a timeline entry's next-due date in step with it.
// Call inside the transaction that saved the entry. `previousNextDue` is the date the
// entry had before this save (undefined for a new entry).
//
// The reminder's date is touched only when the entry's date actually changed, so
// editing an entry whose reminder was already done does not bring the reminder back.
export async function syncLinkedReminder(
  client: PoolClient,
  entry: Entry,
  previousNextDue?: string | null
): Promise<void> {
  const type = REMINDER_TYPE[entry.type];

  if (!type || !entry.next_due_date) {
    await client.query('DELETE FROM reminders WHERE source_entry_id = $1', [entry.id]);
    return;
  }

  const existing = (await client.query('SELECT id FROM reminders WHERE source_entry_id = $1', [entry.id])).rows[0];
  if (!existing) {
    await client.query(
      `INSERT INTO reminders (pet_id, type, title, repeat_kind, next_due_on, source_entry_id, created_by)
       VALUES ($1, $2, $3, 'none', $4, $5, $6)`,
      [entry.pet_id, type, entry.title, entry.next_due_date, entry.id, entry.created_by ?? null]
    );
    return;
  }

  if (previousNextDue !== entry.next_due_date) {
    await client.query('UPDATE reminders SET title = $1, next_due_on = $2, updated_at = NOW() WHERE id = $3', [
      entry.title,
      entry.next_due_date,
      existing.id,
    ]);
  } else {
    await client.query('UPDATE reminders SET title = $1, updated_at = NOW() WHERE id = $2', [entry.title, existing.id]);
  }
}
