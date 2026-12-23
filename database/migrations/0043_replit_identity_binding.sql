ALTER TABLE users ADD COLUMN IF NOT EXISTS replit_id varchar;
CREATE UNIQUE INDEX IF NOT EXISTS users_replit_id_unique ON users (replit_id);