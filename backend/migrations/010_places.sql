-- Pet-friendly places, door stickers, first-visit points, feedback and reports.

CREATE TABLE places (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
    kind VARCHAR(12) NOT NULL CHECK (kind IN ('cafe', 'bar', 'restaurant', 'other')),
    description TEXT,
    address VARCHAR(200),
    city VARCHAR(100),
    postal_code VARCHAR(10),
    phone VARCHAR(20),
    website TEXT,
    hours TEXT,
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    -- What the place declares about pets.
    pets_allowed VARCHAR(8) NOT NULL CHECK (pets_allowed IN ('inside', 'outside')),
    water_bowl BOOLEAN NOT NULL DEFAULT FALSE,
    size_limit VARCHAR(120),
    photo_name VARCHAR(40),
    -- Set by an admin to take the place off the map, its page and check-ins.
    hidden_at TIMESTAMPTZ,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((lat IS NULL) = (lng IS NULL))
);

ALTER TABLE shops ADD COLUMN photo_name VARCHAR(40);

-- The code on a door sticker. One in use per shop or place; an admin can replace it.
CREATE TABLE stickers (
    code VARCHAR(10) PRIMARY KEY,
    listing_type VARCHAR(5) NOT NULL CHECK (listing_type IN ('shop', 'place')),
    listing_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    replaced_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX idx_stickers_active ON stickers(listing_type, listing_id) WHERE replaced_at IS NULL;

-- A first visit, with the points it earned and the answer to "was it as described?".
CREATE TABLE checkins (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    listing_type VARCHAR(5) NOT NULL CHECK (listing_type IN ('shop', 'place')),
    listing_id UUID NOT NULL,
    points INT NOT NULL,
    as_described BOOLEAN,
    answered_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Once per listing per person, ever.
    UNIQUE (user_id, listing_type, listing_id)
);

CREATE INDEX idx_checkins_listing ON checkins(listing_type, listing_id);

CREATE TABLE listing_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    listing_type VARCHAR(5) NOT NULL CHECK (listing_type IN ('shop', 'place')),
    listing_id UUID NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason VARCHAR(500) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ,
    resolved_by UUID REFERENCES users(id) ON DELETE SET NULL
);

-- One open report per person per listing.
CREATE UNIQUE INDEX idx_listing_reports_open ON listing_reports(listing_type, listing_id, user_id) WHERE resolved_at IS NULL;
