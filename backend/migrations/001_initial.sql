-- Initial schema: everything the application needs, from an empty database.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TYPE user_role AS ENUM ('owner', 'admin');
CREATE TYPE species_type AS ENUM ('dog', 'cat', 'other');

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    email VARCHAR(255) UNIQUE NOT NULL,
    password VARCHAR(255) NOT NULL,
    role user_role NOT NULL DEFAULT 'owner',
    name VARCHAR(100),
    contact_info TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE pets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    species species_type NOT NULL,
    breed VARCHAR(100),
    date_of_birth DATE,
    weight_kg DECIMAL(5,2),
    photo_url TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE vaccinations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pet_id UUID NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
    vaccine_name VARCHAR(200) NOT NULL,
    date_administered DATE NOT NULL,
    next_due_date DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE medical_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pet_id UUID NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    description TEXT NOT NULL,
    attachment_url TEXT,
    created_by UUID REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE reminders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pet_id UUID REFERENCES pets(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    date DATE NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type VARCHAR(50) NOT NULL,
    title VARCHAR(200) NOT NULL,
    body TEXT,
    data JSONB,
    is_read BOOLEAN DEFAULT FALSE,
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_pets_owner_id ON pets(owner_id);
CREATE INDEX idx_vaccinations_pet_id ON vaccinations(pet_id);
CREATE INDEX idx_vaccinations_next_due_date ON vaccinations(next_due_date);
CREATE INDEX idx_medical_history_pet_id ON medical_history(pet_id);
CREATE INDEX idx_reminders_user_id ON reminders(user_id);
CREATE INDEX idx_reminders_date ON reminders(date);
CREATE INDEX idx_notifications_user ON notifications(user_id, is_read, created_at DESC);

-- Stores

-- Store status enum
DO $$ BEGIN
  CREATE TYPE store_status AS ENUM ('pending', 'approved', 'rejected', 'suspended');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Integration type enum
DO $$ BEGIN
  CREATE TYPE integration_type AS ENUM ('manual', 'webhook', 'woocommerce', 'shopify', 'opencart', 'prestashop', 'custom');
EXCEPTION
  WHEN duplicate_object THEN null;
END $$;

-- Stores table
CREATE TABLE IF NOT EXISTS stores (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  owner_id UUID REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(50),
  website VARCHAR(500),
  logo_url VARCHAR(500),

  -- Location
  address VARCHAR(500),
  city VARCHAR(100),
  postal_code VARCHAR(20) NOT NULL,
  latitude DECIMAL(10, 8),
  longitude DECIMAL(11, 8),

  -- Business info
  tax_id VARCHAR(50),
  business_type VARCHAR(100),

  -- Status
  status store_status DEFAULT 'pending',
  status_notes TEXT,
  approved_at TIMESTAMPTZ,
  approved_by UUID REFERENCES users(id),

  -- Settings
  notification_enabled BOOLEAN DEFAULT true,
  auto_sync_enabled BOOLEAN DEFAULT false,

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Product categories
CREATE TABLE IF NOT EXISTS product_categories (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(100) NOT NULL,
  slug VARCHAR(100) UNIQUE NOT NULL,
  description TEXT,
  icon VARCHAR(50),
  parent_id UUID REFERENCES product_categories(id),
  sort_order INT DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Products table
CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
  category_id UUID REFERENCES product_categories(id),
  external_id VARCHAR(255), -- ID from e-shop system

  name VARCHAR(255) NOT NULL,
  description TEXT,
  brand VARCHAR(100),
  sku VARCHAR(100),
  barcode VARCHAR(100),

  -- Pricing
  price DECIMAL(10, 2) NOT NULL,
  original_price DECIMAL(10, 2), -- Price before discount
  currency VARCHAR(3) DEFAULT 'EUR',

  -- Inventory
  stock_quantity INT DEFAULT 0,
  stock_status VARCHAR(50) DEFAULT 'in_stock', -- in_stock, out_of_stock, low_stock

  -- Media
  image_url VARCHAR(500),
  images JSONB DEFAULT '[]', -- Array of image URLs

  -- Attributes
  weight DECIMAL(10, 3),
  weight_unit VARCHAR(10) DEFAULT 'kg',
  attributes JSONB DEFAULT '{}', -- Flexible attributes (size, color, etc.)

  -- Status
  is_active BOOLEAN DEFAULT true,
  is_featured BOOLEAN DEFAULT false,

  -- SEO
  slug VARCHAR(255),
  meta_title VARCHAR(255),
  meta_description TEXT,

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  synced_at TIMESTAMPTZ -- Last sync from e-shop
);

-- Price history for tracking changes and discounts
CREATE TABLE IF NOT EXISTS price_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  price DECIMAL(10, 2) NOT NULL,
  original_price DECIMAL(10, 2),
  discount_percentage INT,
  recorded_at TIMESTAMPTZ DEFAULT NOW()
);

-- Store integrations (e-shop connections)
CREATE TABLE IF NOT EXISTS store_integrations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  store_id UUID NOT NULL REFERENCES stores(id) ON DELETE CASCADE,

  integration_type integration_type NOT NULL,
  name VARCHAR(100), -- Friendly name for the integration

  -- Connection details
  api_url VARCHAR(500),
  api_key VARCHAR(500),
  api_secret VARCHAR(500),
  webhook_url VARCHAR(500), -- Our webhook endpoint for this store
  webhook_secret VARCHAR(255), -- Secret for verifying webhooks

  -- OAuth (for platforms that use it)
  access_token TEXT,
  refresh_token TEXT,
  token_expires_at TIMESTAMPTZ,

  -- Settings
  sync_products BOOLEAN DEFAULT true,
  sync_inventory BOOLEAN DEFAULT true,
  sync_prices BOOLEAN DEFAULT true,
  sync_interval_minutes INT DEFAULT 60,

  -- Status
  is_active BOOLEAN DEFAULT true,
  last_sync_at TIMESTAMPTZ,
  last_sync_status VARCHAR(50),
  last_sync_error TEXT,

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Sync logs
CREATE TABLE IF NOT EXISTS sync_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  integration_id UUID NOT NULL REFERENCES store_integrations(id) ON DELETE CASCADE,
  started_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  status VARCHAR(50) NOT NULL, -- running, success, failed, partial
  products_synced INT DEFAULT 0,
  products_created INT DEFAULT 0,
  products_updated INT DEFAULT 0,
  products_failed INT DEFAULT 0,
  error_message TEXT,
  details JSONB
);

-- User favorites
CREATE TABLE IF NOT EXISTS user_favorites (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, product_id)
);

-- User notification preferences
CREATE TABLE IF NOT EXISTS user_notification_preferences (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

  -- Discount notifications
  discount_notifications BOOLEAN DEFAULT true,
  discount_threshold INT DEFAULT 10, -- Minimum discount % to notify

  -- Location filter
  postal_code_filter VARCHAR(20),
  max_distance_km INT,
  latitude DECIMAL(10, 8),
  longitude DECIMAL(11, 8),

  -- Categories to watch
  watched_categories UUID[] DEFAULT '{}',

  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id)
);

-- Discount notifications queue
CREATE TABLE IF NOT EXISTS discount_notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,

  old_price DECIMAL(10, 2),
  new_price DECIMAL(10, 2),
  discount_percentage INT,

  status VARCHAR(50) DEFAULT 'pending', -- pending, sent, failed
  sent_at TIMESTAMPTZ,

  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_stores_postal_code ON stores(postal_code);
CREATE INDEX IF NOT EXISTS idx_stores_status ON stores(status);
CREATE INDEX IF NOT EXISTS idx_stores_location ON stores(latitude, longitude);

CREATE INDEX IF NOT EXISTS idx_products_store ON products(store_id);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_price ON products(price);
CREATE INDEX IF NOT EXISTS idx_products_active ON products(is_active);
CREATE INDEX IF NOT EXISTS idx_products_external ON products(store_id, external_id);

CREATE INDEX IF NOT EXISTS idx_price_history_product ON price_history(product_id);
CREATE INDEX IF NOT EXISTS idx_price_history_date ON price_history(recorded_at);

CREATE INDEX IF NOT EXISTS idx_user_favorites_user ON user_favorites(user_id);
CREATE INDEX IF NOT EXISTS idx_user_favorites_product ON user_favorites(product_id);

CREATE INDEX IF NOT EXISTS idx_discount_notifications_user ON discount_notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_discount_notifications_status ON discount_notifications(status);

-- Insert default categories
INSERT INTO product_categories (name, slug, icon, sort_order) VALUES
  ('Food', 'food', 'restaurant', 1),
  ('Toys', 'toys', 'toys', 2),
  ('Health', 'health', 'medical_services', 3),
  ('Grooming', 'grooming', 'content_cut', 4),
  ('Accessories', 'accessories', 'pets', 5),
  ('Beds & Furniture', 'beds-furniture', 'bed', 6),
  ('Clothing', 'clothing', 'checkroom', 7),
  ('Training', 'training', 'school', 8)
ON CONFLICT (slug) DO NOTHING;
