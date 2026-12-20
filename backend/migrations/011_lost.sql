-- Lost pets: the report an owner opens, sightings from anyone, and who was alerted.

CREATE TABLE lost_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pet_id UUID NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    -- The secret part of the public link.
    token VARCHAR(32) NOT NULL UNIQUE,
    last_seen_at TIMESTAMPTZ NOT NULL,
    -- Where it was last seen. Removed 30 days after the pet is found.
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    description VARCHAR(1000),
    -- How far out helpers have been alerted so far, in kilometres.
    alerted_km INT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    found_at TIMESTAMPTZ
);

-- One open report per pet.
CREATE UNIQUE INDEX idx_lost_reports_open ON lost_reports(pet_id) WHERE found_at IS NULL;

CREATE TABLE sightings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    lost_report_id UUID NOT NULL REFERENCES lost_reports(id) ON DELETE CASCADE,
    source VARCHAR(8) NOT NULL CHECK (source IN ('link', 'collar', 'app')),
    -- Set for a sighting sent from the app, so the person can be thanked.
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    message VARCHAR(1000),
    contact VARCHAR(200),
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sightings_report ON sightings(lost_report_id, created_at DESC);

-- Who was alerted about a report, so nobody is alerted twice as the area widens.
CREATE TABLE lost_alerts (
    lost_report_id UUID NOT NULL REFERENCES lost_reports(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (lost_report_id, user_id)
);

-- "Help find lost pets near me". Near is measured from the place the person saved.
ALTER TABLE users ADD COLUMN help_nearby BOOLEAN NOT NULL DEFAULT FALSE;
-- Kept apart from the place used for nearby offers: switching one on while travelling
-- must not move the other.
ALTER TABLE users ADD COLUMN help_lat DOUBLE PRECISION;
ALTER TABLE users ADD COLUMN help_lng DOUBLE PRECISION;
