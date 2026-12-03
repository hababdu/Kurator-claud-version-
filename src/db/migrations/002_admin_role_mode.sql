ALTER TABLE users
  ADD COLUMN IF NOT EXISTS can_restore_admin BOOLEAN NOT NULL DEFAULT false;

-- Existing admins must retain the ability to switch back to admin mode.
UPDATE users SET can_restore_admin = true WHERE is_admin = true;
