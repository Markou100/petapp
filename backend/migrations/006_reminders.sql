-- Reminders belong to a pet, repeat, have a time of day, and can follow a bag of food.

ALTER TABLE reminders RENAME TO reminders_old;

CREATE TABLE reminders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pet_id UUID NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
    type VARCHAR(20) NOT NULL
        CHECK (type IN ('food', 'medication', 'flea_tick', 'deworming', 'grooming', 'vaccination', 'custom')),
    title VARCHAR(200) NOT NULL CHECK (title <> ''),
    notes TEXT,
    time_of_day TIME NOT NULL DEFAULT '09:00',
    repeat_kind VARCHAR(20) NOT NULL DEFAULT 'none'
        CHECK (repeat_kind IN ('none', 'daily', 'weekly', 'monthly', 'every_n_days')),
    repeat_every INT CHECK (repeat_every BETWEEN 1 AND 365),
    -- For monthly reminders: the day of the month first chosen.
    anchor_day INT CHECK (anchor_day BETWEEN 1 AND 31),
    -- Null once a reminder that does not repeat has been done.
    next_due_on DATE,
    food_bag_grams INT CHECK (food_bag_grams BETWEEN 1 AND 100000),
    food_daily_grams INT CHECK (food_daily_grams >= 1),
    food_started_on DATE,
    remind_days_before INT NOT NULL DEFAULT 3 CHECK (remind_days_before BETWEEN 0 AND 30),
    -- The timeline entry whose next-due date this reminder follows, if any.
    source_entry_id UUID REFERENCES timeline_entries(id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((repeat_kind = 'every_n_days') = (repeat_every IS NOT NULL)),
    CHECK (
        (type = 'food' AND food_bag_grams IS NOT NULL AND food_daily_grams IS NOT NULL
            AND food_started_on IS NOT NULL AND food_daily_grams <= food_bag_grams AND repeat_kind = 'none')
        OR (type <> 'food' AND food_bag_grams IS NULL AND food_daily_grams IS NULL AND food_started_on IS NULL)
    )
);

-- A record of each time a reminder was marked done. It is a history, not a lock:
-- a reminder may be moved back to a date it was once done on and be done again.
-- What stops a double "done" is that the reminder's date has already moved on.
CREATE TABLE reminder_completions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reminder_id UUID NOT NULL REFERENCES reminders(id) ON DELETE CASCADE,
    due_on DATE NOT NULL,
    done_by UUID REFERENCES users(id) ON DELETE SET NULL,
    done_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    timeline_entry_id UUID REFERENCES timeline_entries(id) ON DELETE SET NULL
);

CREATE INDEX idx_reminder_completions_reminder ON reminder_completions (reminder_id, done_at);

-- Old reminders had a title and a date. Those about a pet their author still shares carry over.
INSERT INTO reminders (pet_id, type, title, repeat_kind, next_due_on, created_by, created_at)
SELECT r.pet_id, 'custom', left(btrim(r.title), 200), 'none', r.date, r.user_id, r.created_at
FROM reminders_old r
JOIN pet_members m ON m.pet_id = r.pet_id AND m.user_id = r.user_id
WHERE btrim(r.title) <> '';

DROP TABLE reminders_old;

-- Vaccinations and medication already on the timeline with a next-due date get the
-- reminder that follows it. A date that passed more than two months ago is left
-- alone: it has almost certainly been superseded by a later entry.
INSERT INTO reminders (pet_id, type, title, repeat_kind, next_due_on, source_entry_id, created_by)
SELECT e.pet_id, e.type, e.title, 'none', e.next_due_date, e.id, e.created_by
FROM timeline_entries e
WHERE e.type IN ('vaccination', 'medication')
  AND e.next_due_date IS NOT NULL
  AND e.next_due_date >= CURRENT_DATE - 60
  AND e.title IS NOT NULL AND e.title <> '';

CREATE INDEX idx_reminders_pet_due ON reminders (pet_id, next_due_on);
CREATE UNIQUE INDEX reminders_one_per_entry ON reminders (source_entry_id) WHERE source_entry_id IS NOT NULL;
