-- Qo'lda yaratilgan guruh Telegram chatiga ulanmagan bo'lishi mumkin
ALTER TABLE groups ALTER COLUMN tg_chat_id DROP NOT NULL;
