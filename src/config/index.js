const crypto = require('crypto');
const env = process.env;

const botToken = env.BOT_TOKEN;

const config = {
  port: Number(env.PORT) || 3000,
  databaseUrl: env.DATABASE_URL,
  // 'postgres' (DATABASE_URL) yoki 'channel': baza xotirada ishlaydi, nusxasi yopiq Telegram kanalda saqlanadi
  storage: env.STORAGE === 'channel' ? 'channel' : 'postgres',
  storageChannelId: env.STORAGE_CHANNEL_ID,
  // Dastur bazada o'z sxemasida ishlaydi: boshqa loyiha jadvallari (users, lessons ...) bilan to'qnashmaydi
  dbSchema: env.DB_SCHEMA || 'kurator',
  botToken,
  adminIds: new Set((env.ADMIN_IDS || '').split(',').map(s => s.trim()).filter(Boolean)),
  publicUrl: (env.PUBLIC_URL || env.RENDER_EXTERNAL_URL || '').replace(/\/$/, ''),
  tz: env.TZ_NAME || 'Asia/Tashkent',
  // Telegram webhook maxfiy tokeni (bot tokenidan olinadi, alohida sozlash shart emas)
  webhookSecret: botToken ? crypto.createHash('sha256').update(botToken).digest('hex').slice(0, 48) : null,
  dev: env.DEV === '1',
  initDataMaxAgeSec: 24 * 3600
};

if (!/^[a-z_][a-z0-9_]*$/.test(config.dbSchema)) throw new Error("DB_SCHEMA noto'g'ri (faqat a-z, 0-9, _)");

if (config.dev && env.NODE_ENV === 'production') {
  throw new Error("DEV=1 productionda ishlatilmaydi: Telegram tekshiruvini o'chirib qo'yadi");
}

module.exports = config;
