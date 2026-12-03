const { query } = require('../db/pool');
const config = require('../config');

// Telegram user obyektidan bazadagi foydalanuvchini yaratadi/yangilaydi.
// Adminlik ADMIN_IDS ro'yxatidan olinadi (bir marta admin bo'lgan bazada ham admin bo'lib qoladi).
async function upsertFromTelegram(tgUser) {
  const isAdmin = config.adminIds.has(String(tgUser.id));
  const { rows } = await query(
    `INSERT INTO users(tg_id, first_name, last_name, username, is_admin)
     VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (tg_id) DO UPDATE SET
       first_name = EXCLUDED.first_name,
       last_name = EXCLUDED.last_name,
       username = EXCLUDED.username,
       is_admin = users.is_admin OR EXCLUDED.is_admin
     RETURNING id, tg_id, first_name, last_name, username, is_admin`,
    [tgUser.id, tgUser.first_name || '', tgUser.last_name || null, tgUser.username || null, isAdmin]);
  return rows[0];
}

async function listAdminTgIds() {
  const { rows } = await query(`SELECT tg_id FROM users WHERE is_admin`);
  const ids = new Set(rows.map(r => String(r.tg_id)));
  config.adminIds.forEach(id => ids.add(id));
  return [...ids];
}

module.exports = { upsertFromTelegram, listAdminTgIds };
