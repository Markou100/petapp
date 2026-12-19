-- Vet-Pet Connectivity System Migration
-- Run: psql -d petapp -f src/migrations/vet_connectivity.sql

-- ============================================
-- 1. MODIFY EXISTING TABLES
-- ============================================

-- Allow multiple vets per pet (remove single vet constraint)
ALTER TABLE vet_connections DROP CONSTRAINT IF EXISTS vet_connections_pet_id_key;
ALTER TABLE vet_connections ADD CONSTRAINT vet_connections_pet_vet_unique UNIQUE(pet_id, vet_id);

-- Extend users table for vet profiles
ALTER TABLE users ADD COLUMN IF NOT EXISTS license_number VARCHAR(50);
ALTER TABLE users ADD COLUMN IF NOT EXISTS license_verified BOOLEAN DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS specialization VARCHAR(100);
ALTER TABLE users ADD COLUMN IF NOT EXISTS office_address TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS office_city VARCHAR(100);
ALTER TABLE users ADD COLUMN IF NOT EXISTS office_postal_code VARCHAR(10);
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone VARCHAR(20);
ALTER TABLE users ADD COLUMN IF NOT EXISTS slot_duration INTEGER DEFAULT 30;

-- Index for vet search
CREATE INDEX IF NOT EXISTS idx_users_vet_city ON users(office_city) WHERE role = 'vet';
CREATE INDEX IF NOT EXISTS idx_users_vet_license ON users(license_number) WHERE role = 'vet';

-- ============================================
-- 2. NEW TABLES
-- ============================================

-- Vet weekly availability schedule
CREATE TABLE IF NOT EXISTS vet_availability (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    vet_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day_of_week INTEGER NOT NULL CHECK (day_of_week BETWEEN 0 AND 6), -- 0=Sunday, 6=Saturday
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT valid_time_range CHECK (start_time < end_time),
    UNIQUE(vet_id, day_of_week, start_time)
);

CREATE INDEX IF NOT EXISTS idx_vet_availability_vet ON vet_availability(vet_id);
CREATE INDEX IF NOT EXISTS idx_vet_availability_day ON vet_availability(day_of_week, is_active);

-- Appointment status enum
DO $$ BEGIN
    CREATE TYPE appointment_status AS ENUM ('pending', 'confirmed', 'cancelled', 'completed');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Appointments table
CREATE TABLE IF NOT EXISTS appointments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    pet_id UUID NOT NULL REFERENCES pets(id) ON DELETE CASCADE,
    vet_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    appointment_date DATE NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    status appointment_status NOT NULL DEFAULT 'pending',
    notes TEXT,
    cancelled_by UUID REFERENCES users(id),
    cancellation_reason TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_appointments_vet ON appointments(vet_id, appointment_date);
CREATE INDEX IF NOT EXISTS idx_appointments_owner ON appointments(owner_id, appointment_date);
CREATE INDEX IF NOT EXISTS idx_appointments_pet ON appointments(pet_id);
CREATE INDEX IF NOT EXISTS idx_appointments_date_status ON appointments(appointment_date, status);

-- Prevent double booking (same vet, same date/time, not cancelled)
CREATE UNIQUE INDEX IF NOT EXISTS idx_appointments_no_double_booking
ON appointments(vet_id, appointment_date, start_time)
WHERE status != 'cancelled';

-- Notification type enum
DO $$ BEGIN
    CREATE TYPE notification_type AS ENUM (
        'booking_confirmed',
        'booking_cancelled',
        'reminder_24h',
        'reminder_1h',
        'new_pet_assigned',
        'appointment_completed'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- Notifications table
CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type notification_type NOT NULL,
    title VARCHAR(200) NOT NULL,
    body TEXT,
    data JSONB, -- appointment_id, pet_id, vet_id, etc.
    is_read BOOLEAN DEFAULT FALSE,
    sent_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_pending ON notifications(sent_at) WHERE sent_at IS NULL;

-- ============================================
-- 3. GRANT PERMISSIONS
-- ============================================

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO petapp;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO petapp;
