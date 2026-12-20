-- Notifications sent from the server: the phones to send to, each person's
-- switches and quiet hours, and the queue of what is waiting to be sent.

CREATE TABLE devices (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    -- A phone's address for notifications. It belongs to whoever registered it last.
    token TEXT NOT NULL UNIQUE,
    platform VARCHAR(10) NOT NULL CHECK (platform IN ('android', 'ios')),
    locale VARCHAR(5) NOT NULL CHECK (locale IN ('el', 'en')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_devices_user ON devices(user_id);

CREATE TABLE notification_settings (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    disabled_kinds TEXT[] NOT NULL DEFAULT '{}',
    quiet_start TIME NOT NULL DEFAULT '22:00',
    quiet_end TIME NOT NULL DEFAULT '08:00'
);

CREATE TABLE push_outbox (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    kind VARCHAR(30) NOT NULL,
    title_el TEXT NOT NULL,
    title_en TEXT NOT NULL,
    body_el TEXT NOT NULL,
    body_en TEXT NOT NULL,
    data JSONB NOT NULL DEFAULT '{}',
    send_after TIMESTAMPTZ NOT NULL,
    attempts INT NOT NULL DEFAULT 0,
    -- Phones that already received it, so a retry does not send it to them again.
    delivered_tokens TEXT[] NOT NULL DEFAULT '{}',
    -- Set while a dispatcher is sending this row; if it dies, the row is free again after this time.
    claimed_until TIMESTAMPTZ,
    sent_at TIMESTAMPTZ,
    failed_at TIMESTAMPTZ,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- What the dispatcher looks for: rows still waiting, soonest first.
CREATE INDEX idx_push_outbox_due ON push_outbox (send_after) WHERE sent_at IS NULL AND failed_at IS NULL;
CREATE INDEX idx_push_outbox_user_kind ON push_outbox (user_id, kind, created_at);
