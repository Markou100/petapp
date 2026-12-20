-- Shops, wish lists and offers.
--
-- The older product catalogue (products, prices, favourites, e-shop links) was built for
-- a different idea and never used. It is removed.

DROP TABLE IF EXISTS discount_notifications, user_notification_preferences, user_favorites, sync_logs,
    store_integrations, price_history, products, product_categories, stores CASCADE;
DROP TYPE IF EXISTS integration_type;
DROP TYPE IF EXISTS store_status;

CREATE TABLE shops (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    -- The account that keeps the shop. The shop stays if that account goes.
    owner_id UUID REFERENCES users(id) ON DELETE SET NULL,
    name VARCHAR(120) NOT NULL CHECK (btrim(name) <> ''),
    description TEXT,
    address VARCHAR(200),
    city VARCHAR(100),
    postal_code VARCHAR(10),
    phone VARCHAR(20),
    website TEXT,
    hours TEXT,
    brands TEXT[] NOT NULL DEFAULT '{}',
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    status VARCHAR(12) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'suspended')),
    status_note TEXT,
    approved_at TIMESTAMPTZ,
    approved_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK ((lat IS NULL) = (lng IS NULL))
);

CREATE INDEX idx_shops_owner ON shops(owner_id);
CREATE INDEX idx_shops_status ON shops(status);

-- What an owner wants for a pet: a brand, a product, or a type of item.
CREATE TABLE wish_items (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pet_id UUID NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
    kind VARCHAR(10) NOT NULL CHECK (kind IN ('brand', 'product', 'type')),
    text VARCHAR(120) NOT NULL,
    -- The text in lower case without accents or doubled spaces: what matching compares.
    norm VARCHAR(120) NOT NULL CHECK (norm <> ''),
    -- 'food' when it came from a food reminder.
    source VARCHAR(10) NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'food')),
    created_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (pet_id, kind, norm)
);

CREATE INDEX idx_wish_items_match ON wish_items(kind, norm);

CREATE TABLE offers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    title VARCHAR(120) NOT NULL CHECK (btrim(title) <> ''),
    brand VARCHAR(120),
    brand_norm VARCHAR(120),
    product VARCHAR(120),
    product_norm VARCHAR(120),
    item_type VARCHAR(120),
    item_type_norm VARCHAR(120),
    discount VARCHAR(60) NOT NULL CHECK (btrim(discount) <> ''),
    starts_on DATE NOT NULL,
    ends_on DATE NOT NULL,
    how VARCHAR(10) NOT NULL CHECK (how IN ('in_shop', 'shipped', 'delivery')),
    link_url TEXT,
    contact_phone VARCHAR(20),
    coupon_code VARCHAR(40),
    withdrawn_at TIMESTAMPTZ,
    -- Set once matching owners have been told. An offer is announced one time.
    announced_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (ends_on >= starts_on),
    CHECK (brand_norm IS NOT NULL OR product_norm IS NOT NULL OR item_type_norm IS NOT NULL)
);

CREATE INDEX idx_offers_shop ON offers(shop_id, created_at DESC);
CREATE INDEX idx_offers_dates ON offers(starts_on, ends_on) WHERE withdrawn_at IS NULL;

-- The code an owner shows in the shop. One per owner per offer, usable once.
CREATE TABLE offer_codes (
    offer_id UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
    -- The offer's shop, kept here so a code is unique in the whole shop: typed at the till,
    -- it can only ever mean one offer.
    shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code VARCHAR(8) NOT NULL,
    redeemed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (offer_id, user_id),
    UNIQUE (shop_id, code)
);

-- Who was told about an offer, and taps on its order link. Counted for the shop, never listed.
CREATE TABLE offer_events (
    offer_id UUID NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind VARCHAR(10) NOT NULL CHECK (kind IN ('told', 'tap')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (offer_id, user_id, kind)
);

-- Whether an owner hears about offers from anywhere in Greece or only from nearby shops,
-- and the place "nearby" is measured from.
ALTER TABLE users ADD COLUMN offers_reach VARCHAR(10) NOT NULL DEFAULT 'anywhere' CHECK (offers_reach IN ('anywhere', 'nearby'));
ALTER TABLE users ADD COLUMN home_lat DOUBLE PRECISION;
ALTER TABLE users ADD COLUMN home_lng DOUBLE PRECISION;
