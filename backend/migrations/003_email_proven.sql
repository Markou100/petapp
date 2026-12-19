-- When the owner showed they control the account's email address: by completing a
-- password reset, or by signing in with Google or Apple where the provider vouches for it.
ALTER TABLE users ADD COLUMN email_verified_at TIMESTAMPTZ;
