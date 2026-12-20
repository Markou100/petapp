-- QR codes: a temporary link that shows a vet the pet's record, and a permanent
-- code on the collar that lets a finder tell the owners.

CREATE TABLE vet_codes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pet_id UUID NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
    -- The secret part of the link. Short-lived, so it is kept as is: the owner's app shows it again.
    token TEXT NOT NULL UNIQUE,
    created_by UUID REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMPTZ NOT NULL,
    cancelled_at TIMESTAMPTZ,
    first_opened_at TIMESTAMPTZ,
    last_opened_at TIMESTAMPTZ,
    open_count INT NOT NULL DEFAULT 0
);

CREATE INDEX idx_vet_codes_pet ON vet_codes(pet_id, created_at DESC);

CREATE TABLE collar_codes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pet_id UUID NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
    code VARCHAR(16) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Set when the owner replaces a lost tag; the old code then shows no pet.
    replaced_at TIMESTAMPTZ
);

-- One code in use per pet.
CREATE UNIQUE INDEX idx_collar_codes_active ON collar_codes(pet_id) WHERE replaced_at IS NULL;

-- A phone number an owner chose to show on the collar page. Empty means contact goes through the app.
ALTER TABLE pets ADD COLUMN collar_phone VARCHAR(20);
-- Who chose to show it. The number goes when that person stops being an owner.
ALTER TABLE pets ADD COLUMN collar_phone_by UUID REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE found_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pet_id UUID NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
    message TEXT,
    contact TEXT,
    -- Where the finder was, if they agreed. Removed after 30 days.
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_found_reports_pet ON found_reports(pet_id, created_at DESC);
