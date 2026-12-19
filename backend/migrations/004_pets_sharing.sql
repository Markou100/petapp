-- Full pet profile, several people per pet, invitations, and private files.

-- More species. The type is replaced rather than extended, because new enum
-- values cannot be used in the same transaction that adds them.
CREATE TYPE species_new AS ENUM ('dog', 'cat', 'rabbit', 'bird', 'rodent', 'reptile', 'fish', 'other');
ALTER TABLE pets ALTER COLUMN species TYPE species_new USING species::text::species_new;
DROP TYPE species_type;
ALTER TYPE species_new RENAME TO species_type;

ALTER TABLE pets ADD COLUMN sex VARCHAR(10) CHECK (sex IN ('male', 'female'));
ALTER TABLE pets ADD COLUMN colour VARCHAR(60);
ALTER TABLE pets ADD COLUMN neutered BOOLEAN;
ALTER TABLE pets ADD COLUMN microchip VARCHAR(15) CHECK (microchip ~ '^[0-9]{15}$');
ALTER TABLE pets ADD COLUMN deceased_at DATE;

CREATE UNIQUE INDEX pets_microchip_unique ON pets (microchip) WHERE microchip IS NOT NULL;

-- Who may touch a pet. This is the only place that says so.
CREATE TABLE pet_members (
    pet_id UUID NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(10) NOT NULL CHECK (role IN ('owner', 'carer')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (pet_id, user_id)
);

CREATE INDEX idx_pet_members_user ON pet_members(user_id);

INSERT INTO pet_members (pet_id, user_id, role)
SELECT id, owner_id, 'owner' FROM pets;

CREATE TABLE pet_invitations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pet_id UUID NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
    role VARCHAR(10) NOT NULL CHECK (role IN ('owner', 'carer')),
    code_hash TEXT NOT NULL UNIQUE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    accepted_by UUID REFERENCES users(id) ON DELETE SET NULL,
    accepted_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_pet_invitations_pet ON pet_invitations(pet_id);

-- Uploaded files. They are reached only through the application, never by a public address.
CREATE TABLE files (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pet_id UUID NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
    uploaded_by UUID REFERENCES users(id) ON DELETE SET NULL,
    stored_name TEXT NOT NULL UNIQUE,
    mime VARCHAR(100) NOT NULL,
    size_bytes INT NOT NULL,
    original_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_files_pet ON files(pet_id);

ALTER TABLE pets ADD COLUMN photo_file_id UUID REFERENCES files(id) ON DELETE SET NULL;
ALTER TABLE medical_history ADD COLUMN attachment_file_id UUID REFERENCES files(id) ON DELETE SET NULL;

-- Carry over files stored under the old path columns. Two old paths that end in the
-- same file name would collide here; the migration then stops rather than lose one.
INSERT INTO files (pet_id, uploaded_by, stored_name, mime, size_bytes)
SELECT id, owner_id, regexp_replace(photo_url, '^.*/', ''), 'application/octet-stream', 0
FROM pets WHERE photo_url IS NOT NULL AND photo_url <> '';

UPDATE pets p SET photo_file_id = f.id
FROM files f
WHERE p.photo_url IS NOT NULL AND f.pet_id = p.id AND f.stored_name = regexp_replace(p.photo_url, '^.*/', '');

INSERT INTO files (pet_id, uploaded_by, stored_name, mime, size_bytes)
SELECT pet_id, created_by, regexp_replace(attachment_url, '^.*/', ''), 'application/octet-stream', 0
FROM medical_history WHERE attachment_url IS NOT NULL AND attachment_url <> '';

UPDATE medical_history h SET attachment_file_id = f.id
FROM files f
WHERE h.attachment_url IS NOT NULL AND f.pet_id = h.pet_id AND f.stored_name = regexp_replace(h.attachment_url, '^.*/', '');

ALTER TABLE pets DROP COLUMN owner_id;
ALTER TABLE pets DROP COLUMN photo_url;
ALTER TABLE medical_history DROP COLUMN attachment_url;
