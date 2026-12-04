-- Vazifa turlari, fayllar, ball tizimi, joker, eslatma jurnali
ALTER TABLE assignments ADD COLUMN kind TEXT NOT NULL DEFAULT 'written' CHECK (kind IN ('written', 'audio', 'test', 'reading'));
ALTER TABLE assignments ADD COLUMN files JSONB NOT NULL DEFAULT '[]';
ALTER TABLE assignment_submissions ADD COLUMN files JSONB NOT NULL DEFAULT '[]';
ALTER TABLE assignment_submissions ADD COLUMN on_time BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE assignment_submissions ALTER COLUMN answer SET DEFAULT '';

ALTER TABLE points DROP CONSTRAINT points_reason_check;
ALTER TABLE points ADD CONSTRAINT points_reason_check CHECK (reason IN
  ('challenge', 'task', 'manual', 'attendance', 'streak', 'help', 'creative', 'structured', 'audio', 'joker'));
-- Avtomatik ballar bir marta beriladi (qayta hisoblashda takrorlanmaydi)
CREATE UNIQUE INDEX points_auto_uq ON points (group_id, user_id, reason, ref_id) WHERE reason IN ('attendance', 'task', 'streak');
CREATE INDEX points_member_time_idx ON points (group_id, user_id, created_at);

-- Joker: bitta vazifa uchun muddatni uzaytirish
CREATE TABLE assignment_extensions (
  assignment_id INT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  used_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (assignment_id, user_id)
);

-- Yuborilgan eslatmalar (takrorlanmasligi uchun)
CREATE TABLE notice_log (
  kind TEXT NOT NULL,
  ref TEXT NOT NULL,
  sent_on DATE NOT NULL,
  PRIMARY KEY (kind, ref, sent_on)
);

-- Botga fayl yuborish rejimi: ustoz vazifaga, talaba javobga fayl biriktiradi
CREATE TABLE attach_state (
  user_id INT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('task', 'sub')),
  ref_id INT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
