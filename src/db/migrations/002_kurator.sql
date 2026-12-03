-- Kurator funksiyalari: davomat, faollik, to'lovlar, chellenjlar, ballar, sozlamalar

ALTER TABLE users ADD COLUMN bot_started BOOLEAN NOT NULL DEFAULT false; -- botga /start bosganmi (shaxsiy xabar yuborish uchun)

ALTER TABLE groups ADD COLUMN default_amount INT;      -- "guruh uchun bir xil oylik" narxi (formani to'ldirish uchun)
ALTER TABLE groups ADD COLUMN default_pay_day INT;

-- Dars boshlanganda bot guruhga "Darsdaman" tugmasi bilan xabar tashlaydi
ALTER TABLE lessons ADD COLUMN checkin_sent_at TIMESTAMPTZ;
ALTER TABLE lessons ADD COLUMN checkin_message_id BIGINT;

CREATE TABLE attendance (
  lesson_id INT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK (status IN ('present', 'late', 'absent')),
  source TEXT NOT NULL CHECK (source IN ('button', 'teacher')),
  marked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  marked_by INT REFERENCES users(id) ON DELETE SET NULL,
  PRIMARY KEY (lesson_id, user_id)
);

-- Guruhdagi faollik: kunlik yozilgan xabarlar va reaksiyalar soni
CREATE TABLE member_activity (
  group_id INT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day DATE NOT NULL,
  messages INT NOT NULL DEFAULT 0,
  reactions INT NOT NULL DEFAULT 0,
  PRIMARY KEY (group_id, user_id, day)
);

-- To'lov rejasi: oylik (har oy shu kunda) yoki bo'lib/bir martalik (aniq sanalar). Talaba+guruh uchun bitta.
CREATE TABLE payment_plans (
  id SERIAL PRIMARY KEY,
  group_id INT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('monthly', 'installments')),
  amount INT NOT NULL CHECK (amount > 0),          -- oylik: oylik narx; installments: jami summa
  pay_day INT CHECK (pay_day BETWEEN 1 AND 28),    -- faqat oylik uchun
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (group_id, user_id)
);

-- Har bir to'lov talabi (qarz) alohida qator. Hamma to'lov turi shu jadvalga keladi.
CREATE TABLE charges (
  id SERIAL PRIMARY KEY,
  group_id INT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id INT REFERENCES payment_plans(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  amount INT NOT NULL CHECK (amount > 0),
  due_date DATE NOT NULL,
  paid_at TIMESTAMPTZ,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX charges_unpaid_idx ON charges(due_date) WHERE paid_at IS NULL;
CREATE INDEX charges_member_idx ON charges(group_id, user_id);

-- Bir xil eslatma bir kunda ikki marta ketmasligi uchun
CREATE TABLE reminder_log (
  charge_id INT NOT NULL REFERENCES charges(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  sent_on DATE NOT NULL,
  PRIMARY KEY (charge_id, kind, sent_on)
);

-- Ball daftari: chellenj g'olibligi, keyinchalik vazifa baholari
CREATE TABLE points (
  id SERIAL PRIMARY KEY,
  group_id INT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('challenge', 'task', 'manual')),
  ref_id INT,
  note TEXT,
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX points_member_idx ON points(group_id, user_id);

-- Chellenj/konkurs: admin e'lon qiladi, har guruhda biriktirilgan ustoz o'tkazadi
CREATE TABLE challenges (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  points INT NOT NULL CHECK (points > 0),
  max_winners INT CHECK (max_winners > 0),         -- NULL: cheklanmagan
  deadline DATE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'closed')),
  created_by INT REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE challenge_groups (
  challenge_id INT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  group_id INT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'finished')),
  finished_at TIMESTAMPTZ,
  PRIMARY KEY (challenge_id, group_id)
);

CREATE TABLE challenge_winners (
  challenge_id INT NOT NULL,
  group_id INT NOT NULL,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  points INT NOT NULL,
  awarded_by INT REFERENCES users(id) ON DELETE SET NULL,
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (challenge_id, group_id, user_id),
  FOREIGN KEY (challenge_id, group_id) REFERENCES challenge_groups(challenge_id, group_id) ON DELETE CASCADE
);

CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
