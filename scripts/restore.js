// Zaxira faylidan bazani tiklash: DATABASE_URL (va DB_SCHEMA) sozlangan bo'lishi kerak.
//   npm run restore -- kurator-zaxira-2026-12-14-03-00.json.gz
// DIQQAT: bazadagi hozirgi ma'lumotlar o'chib, fayldagilar bilan almashadi.
const fs = require('fs');
const { withTransaction, pool } = require('../src/db/pool');
const { migrate } = require('../src/db/migrate');
const backup = require('../src/services/backup');

(async () => {
  const file = process.argv[2];
  if (!file) { console.error('Fayl nomini bering: npm run restore -- fayl.json.gz'); process.exit(1); }
  await migrate(); // jadvallar mavjud bo'lsin
  const counts = await backup.restore(fs.readFileSync(file), { withTransaction });
  console.log('Tiklandi:', counts);
  await pool.end();
})().catch(e => { console.error('Tiklab bo\'lmadi:', e.message); process.exit(1); });
