const { query, withTransaction } = require('../db/pool');
const config = require('../config');

// Telegram user obyektidan bazadagi foydalanuvchini yaratadi/yangilaydi.
// ADMIN_IDS faqat dastlabki adminni belgilaydi; keyingi adminlik DB orqali boshqariladi.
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

async function setAdmin(userId, enabled) {
  return withTransaction(async c => {
    const target = await c.query('SELECT id, tg_id, is_admin FROM users WHERE id=$1 FOR UPDATE', [userId]);
    if (!target.rowCount) return false;
    if (!enabled && config.adminIds.has(String(target.rows[0].tg_id))) {
      const err = new Error('ADMIN_IDS orqali belgilangan asosiy adminni olib tashlab bo\'lmaydi');
      err.status = 403;
      throw err;
    }
    if (!enabled && target.rows[0].is_admin) {
      // Bir vaqtda bir nechta admin o'zini pasaytirib yubormasligi uchun admin qatorlarini qulflaymiz.
      await c.query('SELECT id FROM users WHERE is_admin=true FOR UPDATE');
      const count = await c.query('SELECT count(*)::int AS total FROM users WHERE is_admin=true');
      if (count.rows[0].total <= 1) {
        const err = new Error('Kamida bitta admin qolishi kerak');
        err.status = 400;
        throw err;
      }
    }
    await c.query('UPDATE users SET is_admin=$2 WHERE id=$1', [userId, enabled]);
    return true;
  });
}

async function listAdminTgIds() {
  const { rows } = await query(`SELECT tg_id FROM users WHERE is_admin`);
  const ids = new Set(rows.map(r => String(r.tg_id)));
  config.adminIds.forEach(id => ids.add(id));
  return [...ids];
}

module.exports = { upsertFromTelegram, setAdmin, listAdminTgIds };