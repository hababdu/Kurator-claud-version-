const config = require('./config');
const { createApp } = require('./app');
const { migrate } = require('./db/migrate');
const { pool } = require('./db/pool');
const { createBot, launch } = require('./bot');
const jobs = require('./jobs');

async function main() {
  if (!config.databaseUrl) throw new Error('DATABASE_URL berilmagan');
  if (!config.dev && !config.botToken) throw new Error('BOT_TOKEN berilmagan');
  if (!config.dev && !config.adminIds.size) console.warn('ADMIN_IDS bo\'sh: hech kim admin bo\'la olmaydi');
  if (config.dev) console.warn("DIQQAT: DEV rejimi yoqilgan (Telegram tekshiruvi o'chiq)");

  await migrate();
  const bot = config.botToken ? createBot() : null;
  const server = createApp({ bot }).listen(config.port, () => console.log('Server ishga tushdi:', config.port));
  if (bot) {
    await launch(bot).catch(e => console.error('Bot ishga tushmadi:', e.message));
    jobs.start(); // dars boshlanishi va to'lov eslatmalari (faqat bot bor bo'lsa)
  }

  const stop = () => server.close(() => pool.end().then(() => process.exit(0)));
  process.on('SIGTERM', stop);
  process.on('SIGINT', stop);
}

main().catch(e => {
  console.error('Ishga tushmadi:', e.message);
  process.exit(1);
});
