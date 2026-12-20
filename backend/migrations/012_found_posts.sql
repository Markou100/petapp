-- A pet someone found that nobody has reported missing, and the day a pet joined its family.

CREATE TABLE found_posts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    photo_name VARCHAR(40),
    lat DOUBLE PRECISION NOT NULL,
    lng DOUBLE PRECISION NOT NULL,
    species species_type,
    description VARCHAR(1000),
    contact VARCHAR(200),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Set when its author closes it, an admin removes it, or it turns 30 days old.
    closed_at TIMESTAMPTZ
);

CREATE INDEX idx_found_posts_open ON found_posts(created_at DESC) WHERE closed_at IS NULL;
CREATE INDEX idx_found_posts_user ON found_posts(user_id);

-- For the anniversary share card.
ALTER TABLE pets ADD COLUMN joined_on DATE;
