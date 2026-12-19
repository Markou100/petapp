-- Community System Migration
-- Run: psql -d petapp -f src/migrations/community_system.sql

-- ============================================
-- 1. ENUM TYPES
-- ============================================

DO $$ BEGIN
    CREATE TYPE post_type AS ENUM ('text', 'photo', 'link', 'poll');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE visibility_type AS ENUM ('public', 'followers', 'private');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE vote_type AS ENUM ('up', 'down');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE report_status AS ENUM ('pending', 'reviewed', 'resolved', 'dismissed');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE report_reason AS ENUM (
        'spam', 'harassment', 'misinformation', 'inappropriate',
        'off_topic', 'self_promotion', 'other'
    );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE moderation_action AS ENUM (
        'warning', 'post_removed', 'comment_removed',
        'user_muted', 'user_banned'
    );
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- ============================================
-- 2. USER TABLE EXTENSIONS
-- ============================================

ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS banner_url TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS community_karma INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS post_count INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS comment_count INTEGER DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_moderator BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_community_banned BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS ban_expires_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS ban_reason TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS show_pets_on_profile BOOLEAN DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS show_activity_on_profile BOOLEAN DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS allow_location_sharing BOOLEAN DEFAULT FALSE;

-- ============================================
-- 3. CATEGORIES TABLE
-- ============================================

CREATE TABLE IF NOT EXISTS community_categories (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(100) NOT NULL UNIQUE,
    slug VARCHAR(100) NOT NULL UNIQUE,
    description TEXT,
    icon VARCHAR(50),
    color VARCHAR(7),
    sort_order INTEGER DEFAULT 0,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed default categories
INSERT INTO community_categories (name, slug, description, icon, color, sort_order) VALUES
    ('Dog Owners', 'dog-owners', 'Community for dog lovers', 'pets', '#FF6B35', 1),
    ('Cat Owners', 'cat-owners', 'Community for cat lovers', 'pets', '#8B5CF6', 2),
    ('Health Tips', 'health-tips', 'Pet health and wellness advice', 'health_and_safety', '#10B981', 3),
    ('Training', 'training', 'Pet training tips and tricks', 'school', '#F59E0B', 4),
    ('Local Events', 'local-events', 'Pet-related events in your area', 'event', '#3B82F6', 5),
    ('Adoption', 'adoption', 'Pet adoption and rescue', 'favorite', '#EC4899', 6),
    ('Lost & Found', 'lost-found', 'Help find lost pets', 'search', '#EF4444', 7),
    ('General', 'general', 'General pet discussions', 'forum', '#6B7280', 100)
ON CONFLICT (slug) DO NOTHING;

-- ============================================
-- 4. TAGS TABLE
-- ============================================

CREATE TABLE IF NOT EXISTS community_tags (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(50) NOT NULL UNIQUE,
    slug VARCHAR(50) NOT NULL UNIQUE,
    usage_count INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tags_usage ON community_tags(usage_count DESC);
CREATE INDEX IF NOT EXISTS idx_tags_name ON community_tags(name);

-- ============================================
-- 5. POSTS TABLE
-- ============================================

CREATE TABLE IF NOT EXISTS community_posts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    category_id UUID REFERENCES community_categories(id) ON DELETE SET NULL,

    -- Content
    title VARCHAR(300) NOT NULL,
    content TEXT,
    post_type post_type NOT NULL DEFAULT 'text',
    link_url TEXT,

    -- Media (multiple photos support)
    media_urls JSONB DEFAULT '[]'::jsonb,

    -- Location (optional)
    location_lat DECIMAL(10, 8),
    location_lng DECIMAL(11, 8),
    location_name VARCHAR(200),
    location_radius_km DECIMAL(5,2),

    -- Pet association (optional)
    pet_id UUID REFERENCES pets(id) ON DELETE SET NULL,

    -- Privacy & visibility
    visibility visibility_type NOT NULL DEFAULT 'public',

    -- Engagement counters (denormalized for performance)
    upvotes INTEGER DEFAULT 0,
    downvotes INTEGER DEFAULT 0,
    score INTEGER GENERATED ALWAYS AS (upvotes - downvotes) STORED,
    comment_count INTEGER DEFAULT 0,
    view_count INTEGER DEFAULT 0,

    -- Moderation
    is_pinned BOOLEAN DEFAULT FALSE,
    is_locked BOOLEAN DEFAULT FALSE,
    is_removed BOOLEAN DEFAULT FALSE,
    removed_reason TEXT,
    removed_by UUID REFERENCES users(id),
    removed_at TIMESTAMPTZ,

    -- Timestamps
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),

    -- For "hot" ranking algorithm
    hot_score DECIMAL(15, 6) DEFAULT 0
);

-- Indexes for efficient queries
CREATE INDEX IF NOT EXISTS idx_posts_author ON community_posts(author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_category ON community_posts(category_id, created_at DESC) WHERE is_removed = FALSE;
CREATE INDEX IF NOT EXISTS idx_posts_hot ON community_posts(hot_score DESC) WHERE is_removed = FALSE;
CREATE INDEX IF NOT EXISTS idx_posts_new ON community_posts(created_at DESC) WHERE is_removed = FALSE;
CREATE INDEX IF NOT EXISTS idx_posts_top ON community_posts(score DESC, created_at DESC) WHERE is_removed = FALSE;
CREATE INDEX IF NOT EXISTS idx_posts_location ON community_posts(location_lat, location_lng) WHERE location_lat IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_posts_pet ON community_posts(pet_id) WHERE pet_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_posts_visibility ON community_posts(visibility, created_at DESC);

-- Full-text search index
CREATE INDEX IF NOT EXISTS idx_posts_search ON community_posts
USING gin(to_tsvector('english', coalesce(title, '') || ' ' || coalesce(content, '')));

-- ============================================
-- 6. POST-TAG JUNCTION TABLE
-- ============================================

CREATE TABLE IF NOT EXISTS post_tags (
    post_id UUID NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
    tag_id UUID NOT NULL REFERENCES community_tags(id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, tag_id)
);

CREATE INDEX IF NOT EXISTS idx_post_tags_tag ON post_tags(tag_id);

-- ============================================
-- 7. COMMENTS TABLE (Threaded)
-- ============================================

CREATE TABLE IF NOT EXISTS community_comments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    post_id UUID NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    parent_id UUID REFERENCES community_comments(id) ON DELETE CASCADE,

    -- Content
    content TEXT NOT NULL,

    -- Engagement counters
    upvotes INTEGER DEFAULT 0,
    downvotes INTEGER DEFAULT 0,
    score INTEGER GENERATED ALWAYS AS (upvotes - downvotes) STORED,
    reply_count INTEGER DEFAULT 0,

    -- Threading depth (max 5 levels)
    depth INTEGER DEFAULT 0,

    -- Path for efficient tree queries (materialized path pattern)
    path TEXT,

    -- Moderation
    is_removed BOOLEAN DEFAULT FALSE,
    removed_reason TEXT,
    removed_by UUID REFERENCES users(id),
    removed_at TIMESTAMPTZ,

    -- Timestamps
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comments_post ON community_comments(post_id, created_at ASC) WHERE is_removed = FALSE;
CREATE INDEX IF NOT EXISTS idx_comments_parent ON community_comments(parent_id);
CREATE INDEX IF NOT EXISTS idx_comments_author ON community_comments(author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_path ON community_comments(path);
CREATE INDEX IF NOT EXISTS idx_comments_top ON community_comments(post_id, score DESC) WHERE is_removed = FALSE;

-- ============================================
-- 8. VOTES TABLE (Posts and Comments)
-- ============================================

CREATE TABLE IF NOT EXISTS community_votes (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id UUID REFERENCES community_posts(id) ON DELETE CASCADE,
    comment_id UUID REFERENCES community_comments(id) ON DELETE CASCADE,
    vote vote_type NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),

    -- Ensure vote is for either post or comment, not both
    CONSTRAINT vote_target_check CHECK (
        (post_id IS NOT NULL AND comment_id IS NULL) OR
        (post_id IS NULL AND comment_id IS NOT NULL)
    )
);

-- Unique vote per user per target (using partial unique indexes)
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_post_vote ON community_votes(user_id, post_id) WHERE post_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_comment_vote ON community_votes(user_id, comment_id) WHERE comment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_votes_user ON community_votes(user_id);
CREATE INDEX IF NOT EXISTS idx_votes_post ON community_votes(post_id) WHERE post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_votes_comment ON community_votes(comment_id) WHERE comment_id IS NOT NULL;

-- ============================================
-- 9. FOLLOWS TABLE
-- ============================================

CREATE TABLE IF NOT EXISTS user_follows (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    follower_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    following_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),

    CONSTRAINT no_self_follow CHECK (follower_id != following_id),
    UNIQUE (follower_id, following_id)
);

CREATE INDEX IF NOT EXISTS idx_follows_follower ON user_follows(follower_id);
CREATE INDEX IF NOT EXISTS idx_follows_following ON user_follows(following_id);

-- ============================================
-- 10. BOOKMARKS/SAVES TABLE
-- ============================================

CREATE TABLE IF NOT EXISTS post_bookmarks (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id UUID NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ DEFAULT NOW(),

    UNIQUE (user_id, post_id)
);

CREATE INDEX IF NOT EXISTS idx_bookmarks_user ON post_bookmarks(user_id, created_at DESC);

-- ============================================
-- 11. REPORTS TABLE
-- ============================================

CREATE TABLE IF NOT EXISTS community_reports (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    reporter_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    post_id UUID REFERENCES community_posts(id) ON DELETE CASCADE,
    comment_id UUID REFERENCES community_comments(id) ON DELETE CASCADE,

    reason report_reason NOT NULL,
    details TEXT,

    status report_status DEFAULT 'pending',
    reviewed_by UUID REFERENCES users(id),
    reviewed_at TIMESTAMPTZ,
    resolution_notes TEXT,

    created_at TIMESTAMPTZ DEFAULT NOW(),

    CONSTRAINT report_target_check CHECK (
        (post_id IS NOT NULL AND comment_id IS NULL) OR
        (post_id IS NULL AND comment_id IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_reports_status ON community_reports(status, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_reports_post ON community_reports(post_id) WHERE post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_reports_comment ON community_reports(comment_id) WHERE comment_id IS NOT NULL;

-- ============================================
-- 12. MODERATION LOG TABLE
-- ============================================

CREATE TABLE IF NOT EXISTS moderation_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    moderator_id UUID NOT NULL REFERENCES users(id),
    target_user_id UUID REFERENCES users(id),
    post_id UUID REFERENCES community_posts(id) ON DELETE SET NULL,
    comment_id UUID REFERENCES community_comments(id) ON DELETE SET NULL,
    report_id UUID REFERENCES community_reports(id) ON DELETE SET NULL,

    action moderation_action NOT NULL,
    reason TEXT,

    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mod_logs_moderator ON moderation_logs(moderator_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mod_logs_target ON moderation_logs(target_user_id, created_at DESC);

-- ============================================
-- 13. EXTEND NOTIFICATION TYPES
-- ============================================

DO $$ BEGIN
    ALTER TYPE notification_type ADD VALUE 'post_upvoted';
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TYPE notification_type ADD VALUE 'post_commented';
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TYPE notification_type ADD VALUE 'comment_replied';
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TYPE notification_type ADD VALUE 'new_follower';
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TYPE notification_type ADD VALUE 'post_reported';
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    ALTER TYPE notification_type ADD VALUE 'content_removed';
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- ============================================
-- 14. HELPER FUNCTIONS & TRIGGERS
-- ============================================

-- Function to update hot score (Reddit-like algorithm)
CREATE OR REPLACE FUNCTION update_hot_score()
RETURNS TRIGGER AS $$
DECLARE
    s INTEGER;
    order_val DECIMAL;
    sign_val INTEGER;
    seconds DECIMAL;
BEGIN
    s := NEW.upvotes - NEW.downvotes;

    IF s > 0 THEN sign_val := 1;
    ELSIF s < 0 THEN sign_val := -1;
    ELSE sign_val := 0;
    END IF;

    order_val := log(greatest(abs(s), 1));
    seconds := EXTRACT(EPOCH FROM NEW.created_at) - 1134028003;

    NEW.hot_score := sign_val * order_val + seconds / 45000;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_hot_score ON community_posts;
CREATE TRIGGER trigger_update_hot_score
    BEFORE INSERT OR UPDATE OF upvotes, downvotes ON community_posts
    FOR EACH ROW
    EXECUTE FUNCTION update_hot_score();

-- Function to update comment path
CREATE OR REPLACE FUNCTION set_comment_path()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.parent_id IS NULL THEN
        NEW.path := NEW.id::text;
        NEW.depth := 0;
    ELSE
        SELECT path || '.' || NEW.id::text, depth + 1
        INTO NEW.path, NEW.depth
        FROM community_comments
        WHERE id = NEW.parent_id;

        -- Limit depth to 5
        IF NEW.depth > 5 THEN
            NEW.depth := 5;
        END IF;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_set_comment_path ON community_comments;
CREATE TRIGGER trigger_set_comment_path
    BEFORE INSERT ON community_comments
    FOR EACH ROW
    EXECUTE FUNCTION set_comment_path();

-- Function to update post comment count
CREATE OR REPLACE FUNCTION update_post_comment_count()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE community_posts SET comment_count = comment_count + 1 WHERE id = NEW.post_id;
        -- Update parent reply count if nested
        IF NEW.parent_id IS NOT NULL THEN
            UPDATE community_comments SET reply_count = reply_count + 1 WHERE id = NEW.parent_id;
        END IF;
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE community_posts SET comment_count = comment_count - 1 WHERE id = OLD.post_id;
        IF OLD.parent_id IS NOT NULL THEN
            UPDATE community_comments SET reply_count = reply_count - 1 WHERE id = OLD.parent_id;
        END IF;
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_comment_count ON community_comments;
CREATE TRIGGER trigger_update_comment_count
    AFTER INSERT OR DELETE ON community_comments
    FOR EACH ROW
    EXECUTE FUNCTION update_post_comment_count();

-- Function to update user karma on votes
CREATE OR REPLACE FUNCTION update_user_karma()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.post_id IS NOT NULL THEN
            UPDATE users u
            SET community_karma = community_karma + (CASE WHEN NEW.vote = 'up' THEN 1 ELSE -1 END)
            FROM community_posts p
            WHERE p.id = NEW.post_id AND u.id = p.author_id;
        ELSIF NEW.comment_id IS NOT NULL THEN
            UPDATE users u
            SET community_karma = community_karma + (CASE WHEN NEW.vote = 'up' THEN 1 ELSE -1 END)
            FROM community_comments c
            WHERE c.id = NEW.comment_id AND u.id = c.author_id;
        END IF;
    ELSIF TG_OP = 'DELETE' THEN
        IF OLD.post_id IS NOT NULL THEN
            UPDATE users u
            SET community_karma = community_karma - (CASE WHEN OLD.vote = 'up' THEN 1 ELSE -1 END)
            FROM community_posts p
            WHERE p.id = OLD.post_id AND u.id = p.author_id;
        ELSIF OLD.comment_id IS NOT NULL THEN
            UPDATE users u
            SET community_karma = community_karma - (CASE WHEN OLD.vote = 'up' THEN 1 ELSE -1 END)
            FROM community_comments c
            WHERE c.id = OLD.comment_id AND u.id = c.author_id;
        END IF;
    ELSIF TG_OP = 'UPDATE' AND OLD.vote != NEW.vote THEN
        -- Vote changed from up to down or vice versa (change of 2)
        IF NEW.post_id IS NOT NULL THEN
            UPDATE users u
            SET community_karma = community_karma + (CASE WHEN NEW.vote = 'up' THEN 2 ELSE -2 END)
            FROM community_posts p
            WHERE p.id = NEW.post_id AND u.id = p.author_id;
        ELSIF NEW.comment_id IS NOT NULL THEN
            UPDATE users u
            SET community_karma = community_karma + (CASE WHEN NEW.vote = 'up' THEN 2 ELSE -2 END)
            FROM community_comments c
            WHERE c.id = NEW.comment_id AND u.id = c.author_id;
        END IF;
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_karma ON community_votes;
CREATE TRIGGER trigger_update_karma
    AFTER INSERT OR DELETE OR UPDATE ON community_votes
    FOR EACH ROW
    EXECUTE FUNCTION update_user_karma();

-- Function to update post vote counts
CREATE OR REPLACE FUNCTION update_post_votes()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.post_id IS NOT NULL THEN
            IF NEW.vote = 'up' THEN
                UPDATE community_posts SET upvotes = upvotes + 1 WHERE id = NEW.post_id;
            ELSE
                UPDATE community_posts SET downvotes = downvotes + 1 WHERE id = NEW.post_id;
            END IF;
        ELSIF NEW.comment_id IS NOT NULL THEN
            IF NEW.vote = 'up' THEN
                UPDATE community_comments SET upvotes = upvotes + 1 WHERE id = NEW.comment_id;
            ELSE
                UPDATE community_comments SET downvotes = downvotes + 1 WHERE id = NEW.comment_id;
            END IF;
        END IF;
    ELSIF TG_OP = 'DELETE' THEN
        IF OLD.post_id IS NOT NULL THEN
            IF OLD.vote = 'up' THEN
                UPDATE community_posts SET upvotes = upvotes - 1 WHERE id = OLD.post_id;
            ELSE
                UPDATE community_posts SET downvotes = downvotes - 1 WHERE id = OLD.post_id;
            END IF;
        ELSIF OLD.comment_id IS NOT NULL THEN
            IF OLD.vote = 'up' THEN
                UPDATE community_comments SET upvotes = upvotes - 1 WHERE id = OLD.comment_id;
            ELSE
                UPDATE community_comments SET downvotes = downvotes - 1 WHERE id = OLD.comment_id;
            END IF;
        END IF;
    ELSIF TG_OP = 'UPDATE' AND OLD.vote != NEW.vote THEN
        -- Vote changed
        IF NEW.post_id IS NOT NULL THEN
            IF NEW.vote = 'up' THEN
                UPDATE community_posts SET upvotes = upvotes + 1, downvotes = downvotes - 1 WHERE id = NEW.post_id;
            ELSE
                UPDATE community_posts SET upvotes = upvotes - 1, downvotes = downvotes + 1 WHERE id = NEW.post_id;
            END IF;
        ELSIF NEW.comment_id IS NOT NULL THEN
            IF NEW.vote = 'up' THEN
                UPDATE community_comments SET upvotes = upvotes + 1, downvotes = downvotes - 1 WHERE id = NEW.comment_id;
            ELSE
                UPDATE community_comments SET upvotes = upvotes - 1, downvotes = downvotes + 1 WHERE id = NEW.comment_id;
            END IF;
        END IF;
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_post_votes ON community_votes;
CREATE TRIGGER trigger_update_post_votes
    AFTER INSERT OR DELETE OR UPDATE ON community_votes
    FOR EACH ROW
    EXECUTE FUNCTION update_post_votes();

-- Function to update user post count
CREATE OR REPLACE FUNCTION update_user_post_count()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE users SET post_count = post_count + 1 WHERE id = NEW.author_id;
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE users SET post_count = post_count - 1 WHERE id = OLD.author_id;
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_user_post_count ON community_posts;
CREATE TRIGGER trigger_update_user_post_count
    AFTER INSERT OR DELETE ON community_posts
    FOR EACH ROW
    EXECUTE FUNCTION update_user_post_count();

-- Function to update user comment count
CREATE OR REPLACE FUNCTION update_user_comment_count()
RETURNS TRIGGER AS $$
BEGIN
    IF TG_OP = 'INSERT' THEN
        UPDATE users SET comment_count = comment_count + 1 WHERE id = NEW.author_id;
    ELSIF TG_OP = 'DELETE' THEN
        UPDATE users SET comment_count = comment_count - 1 WHERE id = OLD.author_id;
    END IF;
    RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_user_comment_count ON community_comments;
CREATE TRIGGER trigger_update_user_comment_count
    AFTER INSERT OR DELETE ON community_comments
    FOR EACH ROW
    EXECUTE FUNCTION update_user_comment_count();

-- ============================================
-- 15. GRANTS
-- ============================================

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO petapp;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO petapp;
