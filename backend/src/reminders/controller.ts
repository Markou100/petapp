import { Response } from 'express';
import { PoolClient } from 'pg';
import { pool } from '../config/db';
import { sendError } from '../http/errors';
import { todayInAthens } from '../http/dates';
import { isRealDate } from '../middleware/validate';
import { AccessError, PetRequest, petRole, sendAccessError, withPetLocked } from '../pets/access';
import { addDays, foodDates, nextAfterDone, RepeatKind } from './schedule';
import { notify } from '../push/notify';

export const REMINDER_TYPES = ['food', 'medication', 'flea_tick', 'deworming', 'grooming', 'vaccination', 'custom'];
const REPEAT_KINDS = ['none', 'daily', 'weekly', 'monthly', 'every_n_days'];
// Marking one of these done puts a line on the pet's timeline.
const TIMELINE_TYPE: Record<string, string> = {
  medication: 'medication',
  flea_tick: 'medication',
  deworming: 'medication',
  vaccination: 'vaccination',
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface Queryable {
  query: (text: string, params?: unknown[]) => Promise<{ rows: any[] }>;
}

// A reminder as clients see it.
export function presentReminder(row: any) {
  const { anchor_day, created_by, ...reminder } = row;
  const food =
    row.type === 'food'
      ? foodDates({
          bagGrams: row.food_bag_grams,
          dailyGrams: row.food_daily_grams,
          startedOn: row.food_started_on,
          remindDaysBefore: row.remind_days_before,
        })
      : null;
  return {
    ...reminder,
    time_of_day: String(row.time_of_day).slice(0, 5),
    runs_out_on: food ? food.runsOutOn : null,
    linked: row.source_entry_id !== null,
  };
}

async function loadReminder(db: Queryable, id: string) {
  const result = await db.query('SELECT * FROM reminders WHERE id = $1', [id]);
  return result.rows[0];
}

export const remindersOfPets = async (db: Queryable, petIds: string[]) =>
  (await db.query('SELECT * FROM reminders WHERE pet_id = ANY($1) ORDER BY next_due_on NULLS LAST, created_at', [petIds])).rows.map(
    presentReminder
  );

// A whole number of zero or more, as a number or as digits. Anything else is null.
function wholeNumber(value: unknown): number | null {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

// Reads and checks a reminder's fields. `current` is the stored row when changing one.
// Returns the columns to write, with dates already worked out.
function readReminder(body: any, current?: any): { error: string } | { values: Record<string, unknown> } {
  const values: Record<string, unknown> = {};
  const has = (field: string) => field in body && body[field] !== undefined;
  const today = todayInAthens();

  if (!current) {
    if (typeof body.type !== 'string' || !REMINDER_TYPES.includes(body.type)) {
      return { error: `type must be one of: ${REMINDER_TYPES.join(', ')}` };
    }
    values.type = body.type;
  } else if (has('type') && body.type !== current.type) {
    return { error: 'type cannot be changed' };
  }
  const type = (values.type ?? current.type) as string;
  const linked = !!current?.source_entry_id;

  if (linked) {
    // This reminder follows a timeline entry; its date and name are changed there.
    for (const field of ['title', 'next_due_on', 'repeat_kind', 'repeat_every']) {
      if (has(field)) return { error: `${field} follows the timeline entry and is changed there` };
    }
  }

  if (has('title') || !current) {
    if (typeof body.title !== 'string') return { error: 'title is required' };
    const title = body.title.trim();
    if (title === '') return { error: 'title is required' };
    if (title.length > 200) return { error: 'title must be at most 200 characters' };
    values.title = title;
  }

  if (has('notes')) {
    if (body.notes === null || body.notes === '') values.notes = null;
    else if (typeof body.notes !== 'string') return { error: 'notes must be text' };
    else if (body.notes.trim().length > 2000) return { error: 'notes must be at most 2000 characters' };
    else values.notes = body.notes.trim() || null;
  }

  if (has('time_of_day')) {
    if (typeof body.time_of_day !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.time_of_day)) {
      return { error: 'time_of_day must be a time (HH:MM)' };
    }
    values.time_of_day = body.time_of_day;
  }

  if (has('remind_days_before')) {
    const days = wholeNumber(body.remind_days_before);
    if (days === null || days > 30) return { error: 'remind_days_before must be from 0 to 30' };
    if (type !== 'food') return { error: 'remind_days_before belongs to a food reminder' };
    values.remind_days_before = days;
  }

  if (type === 'food') {
    for (const field of ['next_due_on', 'repeat_kind', 'repeat_every']) {
      if (has(field) && body[field] !== null && !(field === 'repeat_kind' && body[field] === 'none')) {
        return { error: `${field} does not apply to a food reminder; its date comes from the bag and the portion` };
      }
    }
    for (const field of ['food_bag_grams', 'food_daily_grams'] as const) {
      if (has(field)) {
        const grams = wholeNumber(body[field]);
        if (grams === null || grams < 1) return { error: `${field} must be a whole number of grams, at least 1` };
        values[field] = grams;
      } else if (!current) {
        return { error: `${field} is required for a food reminder` };
      }
    }
    if (has('food_started_on')) {
      if (typeof body.food_started_on !== 'string' || !isRealDate(body.food_started_on)) {
        return { error: 'food_started_on must be a date (YYYY-MM-DD)' };
      }
      if (body.food_started_on > today) return { error: 'food_started_on cannot be in the future' };
      if (body.food_started_on < addDays(today, -366)) return { error: 'food_started_on is too long ago' };
      values.food_started_on = body.food_started_on;
    } else if (!current) {
      values.food_started_on = today;
    }

    const after = { ...(current || {}), ...values } as any;
    if (after.food_bag_grams > 100000) return { error: 'food_bag_grams must be at most 100000 (100 kg)' };
    if (after.food_daily_grams > after.food_bag_grams) return { error: 'food_daily_grams cannot be more than the bag holds' };
    values.next_due_on = foodDates({
      bagGrams: after.food_bag_grams,
      dailyGrams: after.food_daily_grams,
      startedOn: after.food_started_on,
      remindDaysBefore: after.remind_days_before ?? 3,
    }).dueOn;
    return { values };
  }

  for (const field of ['food_bag_grams', 'food_daily_grams', 'food_started_on']) {
    if (has(field) && body[field] !== null) return { error: `${field} belongs to a food reminder` };
  }

  if (has('next_due_on') || !current) {
    const value = body.next_due_on;
    if (typeof value !== 'string' || !isRealDate(value)) return { error: 'next_due_on must be a date (YYYY-MM-DD)' };
    // The limits are for a date being chosen. The date a reminder already has is
    // accepted back as it is, however old, so an old reminder can still be edited.
    if (value !== current?.next_due_on) {
      if (value > addDays(today, 365 * 5)) return { error: 'next_due_on is too far in the future' };
      if (value < addDays(today, -366)) return { error: 'next_due_on is too long ago' };
    }
    values.next_due_on = value;
  }

  if (has('repeat_kind')) {
    if (typeof body.repeat_kind !== 'string' || !REPEAT_KINDS.includes(body.repeat_kind)) {
      return { error: `repeat_kind must be one of: ${REPEAT_KINDS.join(', ')}` };
    }
    values.repeat_kind = body.repeat_kind;
  }
  const repeat = (values.repeat_kind ?? current?.repeat_kind ?? 'none') as string;

  if (has('repeat_every') && body.repeat_every !== null) {
    const every = wholeNumber(body.repeat_every);
    if (every === null || every < 1 || every > 365) return { error: 'repeat_every must be from 1 to 365' };
    if (repeat !== 'every_n_days') return { error: 'repeat_every belongs to a reminder that repeats every N days' };
    values.repeat_every = every;
  } else if (repeat !== 'every_n_days') {
    if (current?.repeat_every != null || has('repeat_every')) values.repeat_every = null;
  } else if (current?.repeat_every == null) {
    return { error: 'repeat_every is required when repeating every N days' };
  }

  // A monthly reminder remembers its day of the month. It is set when the reminder is
  // created, when its date is really changed, or when it becomes monthly, and not when
  // a form merely sends the same date back, which would turn "the 31st" into "the 28th".
  const dueOn = (values.next_due_on ?? current?.next_due_on) as string | null;
  if (repeat === 'monthly') {
    const dateChanged = values.next_due_on !== undefined && values.next_due_on !== current?.next_due_on;
    const becameMonthly = current?.repeat_kind !== 'monthly';
    if (dueOn && (!current || dateChanged || becameMonthly || current.anchor_day == null)) {
      values.anchor_day = Number(dueOn.slice(8, 10));
    }
  } else if (current?.anchor_day != null) {
    values.anchor_day = null;
  }

  return { values };
}

// Quietly tells everyone else who shares the pet that its reminders changed, so their
// phones refresh and reschedule. It says which pet and nothing about the reminder.
async function tellOthers(client: PoolClient, petId: string, actorId: string): Promise<void> {
  const others = await client.query('SELECT user_id FROM pet_members WHERE pet_id = $1 AND user_id <> $2', [petId, actorId]);
  await notify(client, others.rows.map((o) => o.user_id), {
    kind: 'reminders_changed',
    title: { el: '', en: '' },
    body: { el: '', en: '' },
    data: { pet_id: petId },
  });
}

function handled(res: Response, error: unknown): boolean {
  if (error instanceof AccessError) {
    sendAccessError(res, error);
    return true;
  }
  return false;
}

export const listReminders = async (req: PetRequest, res: Response) => {
  const petId = req.query.pet_id;
  if (petId !== undefined) {
    if (typeof petId !== 'string' || !UUID.test(petId)) {
      return sendError(res, 400, 'validation_failed', 'pet_id must be a valid UUID');
    }
    if (!(await petRole(pool, req.userId!, petId))) return sendError(res, 404, 'not_found', 'Not found');
  }

  // Only reminders of pets the caller shares, and only those still to come. A pet that
  // has passed away keeps its reminders in the database but they stop being shown or raised.
  const result = await pool.query(
    `SELECT r.*, p.name AS pet_name, m.role
     FROM reminders r
     JOIN pets p ON p.id = r.pet_id
     JOIN pet_members m ON m.pet_id = r.pet_id AND m.user_id = $1
     WHERE r.next_due_on IS NOT NULL AND p.deceased_at IS NULL AND ($2::uuid IS NULL OR r.pet_id = $2)
     ORDER BY r.next_due_on, r.time_of_day, r.created_at`,
    [req.userId, petId ?? null]
  );
  res.json(result.rows.map(presentReminder));
};

export const createReminder = async (req: PetRequest, res: Response) => {
  const read = readReminder(req.body);
  if ('error' in read) return sendError(res, 400, 'validation_failed', read.error);

  const columns = Object.keys(read.values);
  try {
    const row = await withPetLocked(pool, req.petId!, req.userId!, 'edit', async (client) => {
      const created = await client.query(
        `INSERT INTO reminders (pet_id, created_by, ${columns.join(', ')})
         VALUES ($1, $2, ${columns.map((_, i) => `$${i + 3}`).join(', ')}) RETURNING *`,
        [req.petId, req.userId, ...columns.map((c) => read.values[c])]
      );
      await tellOthers(client, req.petId!, req.userId!);
      return created.rows[0];
    });
    res.status(201).json(presentReminder(row));
  } catch (error) {
    if (!handled(res, error)) throw error;
  }
};

export const updateReminder = async (req: PetRequest, res: Response) => {
  try {
    const result = await withPetLocked(pool, req.petId!, req.userId!, 'edit', async (client) => {
      const current = (await client.query('SELECT * FROM reminders WHERE id = $1 AND pet_id = $2 FOR UPDATE', [req.params.id, req.petId])).rows[0];
      if (!current) return { missing: true as const };

      const read = readReminder(req.body, current);
      if ('error' in read) return { invalid: read.error };

      const columns = Object.keys(read.values).filter((c) => c !== 'type');
      if (columns.length > 0) {
        await client.query(
          `UPDATE reminders SET ${columns.map((c, i) => `${c} = $${i + 1}`).join(', ')}, updated_at = NOW()
           WHERE id = $${columns.length + 1}`,
          [...columns.map((c) => read.values[c]), current.id]
        );
        await tellOthers(client, req.petId!, req.userId!);
      }
      return { row: await loadReminder(client, current.id) };
    });

    if ('missing' in result) return sendError(res, 404, 'not_found', 'Not found');
    if ('invalid' in result) return sendError(res, 400, 'validation_failed', result.invalid!);
    res.json(presentReminder(result.row));
  } catch (error) {
    if (!handled(res, error)) throw error;
  }
};

export const deleteReminder = async (req: PetRequest, res: Response) => {
  try {
    const outcome = await withPetLocked(pool, req.petId!, req.userId!, 'edit', async (client) => {
      const current = (await client.query('SELECT source_entry_id FROM reminders WHERE id = $1 AND pet_id = $2', [req.params.id, req.petId])).rows[0];
      if (!current) return 'missing';
      if (current.source_entry_id) return 'linked';
      await client.query('DELETE FROM reminders WHERE id = $1', [req.params.id]);
      await tellOthers(client, req.petId!, req.userId!);
      return 'deleted';
    });
    if (outcome === 'missing') return sendError(res, 404, 'not_found', 'Not found');
    if (outcome === 'linked') {
      return sendError(res, 400, 'validation_failed', 'This reminder follows a timeline entry; clear the next-due date there');
    }
    res.status(204).send();
  } catch (error) {
    if (!handled(res, error)) throw error;
  }
};

// Records that this occurrence was done and moves the reminder on. Runs with the pet held,
// so of two people tapping at the same moment only one finds the date still matching.
export async function completeReminder(client: PoolClient, reminder: any, userId: string, today: string) {
  let timelineEntryId: string | null = null;
  const timelineType = reminder.source_entry_id ? null : TIMELINE_TYPE[reminder.type];
  if (timelineType) {
    const entry = await client.query(
      `INSERT INTO timeline_entries (pet_id, created_by, type, entry_date, title)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [reminder.pet_id, userId, timelineType, today, reminder.title]
    );
    timelineEntryId = entry.rows[0].id;
  }

  await client.query(
    'INSERT INTO reminder_completions (reminder_id, due_on, done_by, timeline_entry_id) VALUES ($1, $2, $3, $4)',
    [reminder.id, reminder.next_due_on, userId, timelineEntryId]
  );

  if (reminder.type === 'food') {
    // Done means a new bag was opened today.
    const dates = foodDates({
      bagGrams: reminder.food_bag_grams,
      dailyGrams: reminder.food_daily_grams,
      startedOn: today,
      remindDaysBefore: reminder.remind_days_before,
    });
    // Never today again: a bag that lasts a day or two would otherwise stay "due" after
    // being restarted, and a second tap would restart it once more.
    const tomorrow = addDays(today, 1);
    await client.query('UPDATE reminders SET food_started_on = $1, next_due_on = $2, updated_at = NOW() WHERE id = $3', [
      today,
      dates.dueOn > today ? dates.dueOn : tomorrow,
      reminder.id,
    ]);
  } else {
    const next = nextAfterDone(
      { repeat_kind: reminder.repeat_kind as RepeatKind, repeat_every: reminder.repeat_every, anchor_day: reminder.anchor_day },
      reminder.next_due_on,
      today
    );
    await client.query('UPDATE reminders SET next_due_on = $1, updated_at = NOW() WHERE id = $2', [next, reminder.id]);
  }
}

export const markDone = async (req: PetRequest, res: Response) => {
  const dueOn = req.body?.due_on;
  if (typeof dueOn !== 'string' || !isRealDate(dueOn)) {
    return sendError(res, 400, 'validation_failed', 'due_on must be a date (YYYY-MM-DD)');
  }

  try {
    // Any member may mark a reminder done, carers included.
    const result = await withPetLocked(pool, req.petId!, req.userId!, 'view', async (client) => {
      const reminder = (await client.query('SELECT * FROM reminders WHERE id = $1 AND pet_id = $2 FOR UPDATE', [req.params.id, req.petId])).rows[0];
      if (!reminder) return { missing: true as const };
      if (reminder.next_due_on !== dueOn) return { stale: reminder };

      await completeReminder(client, reminder, req.userId!, todayInAthens());
      await tellOthers(client, req.petId!, req.userId!);
      return { row: await loadReminder(client, reminder.id) };
    });

    if ('missing' in result) return sendError(res, 404, 'not_found', 'Not found');
    if ('stale' in result) {
      // Someone already did it, or this is a second tap: say so and send what is current.
      return res.status(409).json({
        error: 'This reminder was already marked done',
        code: 'already_done',
        reminder: presentReminder(result.stale),
      });
    }
    res.json(presentReminder(result.row));
  } catch (error) {
    if (!handled(res, error)) throw error;
  }
};
