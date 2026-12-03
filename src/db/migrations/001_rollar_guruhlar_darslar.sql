-- Foydalanuvchilar (Telegram akkaunti bo'yicha). Admin global, ustoz/talaba esa guruh bo'yicha.
CREATE TABLE users (
  id SERIAL PRIMARY KEY,
  tg_id BIGINT NOT NULL UNIQUE,
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT,
  username TEXT,
  is_admin BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Guruh = Telegram guruhi = bitta sinf. Bot qo'shilganda 'pending', admin faollashtirgach 'active'.
CREATE TABLE groups (
  id SERIAL PRIMARY KEY,
  tg_chat_id BIGINT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Guruh a'zoligi va guruhdagi roli. Bitta odam bir nechta guruhda bo'lishi mumkin.
CREATE TABLE group_members (
  group_id INT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('teacher', 'student')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'left')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  left_at TIMESTAMPTZ,
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX group_members_user_idx ON group_members(user_id);

-- Kirdi/chiqdi tarixi (keyingi bosqichda statistika uchun)
CREATE TABLE member_events (
  id SERIAL PRIMARY KEY,
  group_id INT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('join', 'leave')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX member_events_group_idx ON member_events(group_id, created_at);

-- Darslar: vazifalar keyingi bosqichda shu darsga bog'lanadi
CREATE TABLE lessons (
  id SERIAL PRIMARY KEY,
  group_id INT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  topic TEXT,
  starts_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned', 'done', 'cancelled')),
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX lessons_group_idx ON lessons(group_id, starts_at);
