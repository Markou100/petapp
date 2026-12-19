-- One timeline per pet replaces the separate vaccination and medical-history lists.

CREATE TABLE timeline_entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pet_id UUID NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
    type VARCHAR(20) NOT NULL
        CHECK (type IN ('vaccination', 'vet_visit', 'medication', 'weight', 'document', 'note')),
    entry_date DATE NOT NULL,
    title VARCHAR(200),
    notes TEXT,
    weight_kg NUMERIC(6,2) CHECK (weight_kg > 0 AND weight_kg <= 500),
    next_due_date DATE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- A weight entry is its number; every other entry needs a title.
    CHECK ((type = 'weight' AND weight_kg IS NOT NULL) OR (type <> 'weight' AND title IS NOT NULL AND title <> ''))
);

CREATE INDEX idx_timeline_pet_date ON timeline_entries (pet_id, entry_date DESC, created_at DESC);

CREATE TABLE timeline_entry_files (
    entry_id UUID NOT NULL REFERENCES timeline_entries(id) ON DELETE CASCADE,
    file_id UUID NOT NULL REFERENCES files(id) ON DELETE CASCADE,
    PRIMARY KEY (entry_id, file_id)
);

CREATE INDEX idx_timeline_entry_files_file ON timeline_entry_files(file_id);

-- Vaccinations carry over as they are. A name that was left empty gets a placeholder
-- so the entry is kept rather than stopping the migration.
INSERT INTO timeline_entries (pet_id, type, entry_date, title, next_due_date, created_at)
SELECT pet_id, 'vaccination', date_administered,
       COALESCE(NULLIF(left(btrim(vaccine_name, E' \t\r\n'), 200), ''), '-'), next_due_date, created_at
FROM vaccinations;

-- History entries had one free-text field. Its first line becomes the title;
-- the whole text is kept as notes whenever the title does not hold all of it.
-- The old id is reused so each entry's attachment can be linked below.
INSERT INTO timeline_entries (id, pet_id, type, entry_date, title, notes, created_by, created_at)
SELECT
    h.id,
    h.pet_id,
    'note',
    h.date,
    t.title,
    CASE WHEN t.title = h.description THEN NULL ELSE h.description END,
    h.created_by,
    h.created_at
FROM medical_history h
CROSS JOIN LATERAL (
    SELECT COALESCE(NULLIF(left(btrim(split_part(h.description, E'\n', 1), E' \t\r\n'), 200), ''), '-') AS title
) t;

-- An attachment is linked only when the file is recorded under the same pet as the entry.
INSERT INTO timeline_entry_files (entry_id, file_id)
SELECT h.id, h.attachment_file_id
FROM medical_history h
JOIN files f ON f.id = h.attachment_file_id AND f.pet_id = h.pet_id;

DROP TABLE vaccinations;
DROP TABLE medical_history;
