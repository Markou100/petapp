-- A pet someone found that nobody has reported missing, and the day a pet joined its family.

CREATE TABLE found_posts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    photo_name VARCHAR(40),
    -- Kept only to about a kilometre: the finder may be at home, and nothing more exact is needed.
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
-- A pet cannot have joined the family before it was born.
ALTER TABLE pets ADD CONSTRAINT pets_joined_after_birth CHECK (joined_on IS NULL OR date_of_birth IS NULL OR joined_on >= date_of_birth);

-- Someone tells the admin a found-pet post is not what it should be. Once per person per post.
CREATE TABLE found_post_reports (
    post_id UUID NOT NULL REFERENCES found_posts(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason VARCHAR(500) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (post_id, user_id)
);
