const { query, withTransaction } = require('../db/pool');
const config = require('../config');

// Telegram user obyektidan bazadagi foydalanuvchini yaratadi/yangilaydi.
// ADMIN_IDS faqat yangi foydalanuvchining boshlang'ich adminligini belgilaydi.
async function upsertFromTelegram(tgUser) {
  const isAdmin = config.adminIds.has(String(tgUser.id));
  const { rows } = await query(
    `INSERT INTO users(tg_id, first_name, last_name, username, is_admin, can_restore_admin)
     VALUES ($1, $2, $3, $4, $5, $5)
     ON CONFLICT (tg_id) DO UPDATE SET
       first_name = EXCLUDED.first_name,
       last_name = EXCLUDED.last_name,
       username = EXCLUDED.username
     RETURNING id, tg_id, first_name, last_name, username, is_admin, can_restore_admin, bot_started`,
    [tgUser.id, tgUser.first_name || '', tgUser.last_name || null, tgUser.username || null, isAdmin]);
  return rows[0];
}

// Admin rejimini vaqtincha o'chiradi va tanlangan guruhdagi rolini belgilaydi.
async function switchAdminMode(userId, groupId, role) {
  if (!['teacher', 'student'].includes(role)) {
    const err = new Error('Rol teacher yoki student bo‘lishi kerak');
    err.status = 400;
    throw err;
  }
  return withTransaction(async c => {
    await c.query('SELECT pg_advisory_xact_lock(8675309)');
    // Admin guruhga hali a'zo bo'lmagan bo'lsa ham, tanlangan guruhga a'zo bo'lib rol rejimiga o'tadi.
    await c.query(
      `INSERT INTO group_members(group_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [groupId, userId]);
    await c.query(
      `UPDATE group_members
       SET role=$3, status='active', left_at=NULL,
           joined_at=CASE WHEN status='left' THEN now() ELSE joined_at END
       WHERE user_id=$1 AND group_id=$2`,
      [userId, groupId, role]);
    await c.query(
      `UPDATE users SET is_admin=false, can_restore_admin=true WHERE id=$1`,
      [userId]);
    return true;
  });
}

// Faqat avval admin bo'lgan foydalanuvchi o'z adminligini qayta yoqa oladi.
async function restoreOwnAdmin(userId) {
  return withTransaction(async c => {
    await c.query('SELECT pg_advisory_xact_lock(8675309)');
    const result = await c.query(
      `UPDATE users SET is_admin=true
       WHERE id=$1 AND can_restore_admin=true
       RETURNING id`,
      [userId]);
    if (!result.rowCount) {
      const err = new Error('Sizda admin rolini qayta yoqish huquqi yo‘q');
      err.status = 403;
      throw err;
    }
    return true;
  });
}

async function setAdmin(userId, enabled, preserveSelfRestore = false) {
  return withTransaction(async c => {
    await c.query('SELECT pg_advisory_xact_lock(8675309)');
    const target = await c.query('SELECT id, tg_id, is_admin FROM users WHERE id=$1 FOR UPDATE', [userId]);
    if (!target.rowCount) return false;
    if (!enabled && target.rows[0].is_admin && !preserveSelfRestore) {
      const count = await c.query('SELECT count(*)::int AS total FROM users WHERE is_admin=true');
      if (count.rows[0].total <= 1) {
        const err = new Error('Kamida bitta admin qolishi kerak');
        err.status = 400;
        throw err;
      }
    }
    await c.query(
      'UPDATE users SET is_admin=$2, can_restore_admin=CASE WHEN $2 THEN true WHEN $3 THEN can_restore_admin ELSE false END WHERE id=$1',
      [userId, enabled, preserveSelfRestore]);
    return true;
  });
}

async function listAdminTgIds() {
  const { rows } = await query(`SELECT tg_id FROM users WHERE is_admin`);
  return rows.map(r => String(r.tg_id));
}

const markBotStarted = (tgId, started) =>
  query(`UPDATE users SET bot_started=$2 WHERE tg_id=$1`, [tgId, !!started]);

module.exports = { upsertFromTelegram, setAdmin, switchAdminMode, restoreOwnAdmin, listAdminTgIds, markBotStarted };
