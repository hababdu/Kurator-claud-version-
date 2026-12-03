const { query, withTransaction } = require('../db/pool');
const { badRequest, forbidden, notFound } = require('../lib/errors');

/* ---------- Ruxsatlar ---------- */

// 'admin' | 'teacher' | 'student' | null. Admin hamma guruhni ko'radi; qolganlar faqat faol guruhdagi a'zoligini.
async function roleOf(user, groupId) {
  const g = await query(`SELECT status FROM groups WHERE id=$1`, [groupId]);
  if (!g.rowCount) return null;
  if (user.is_admin) return 'admin';
  if (g.rows[0].status !== 'active') return null;
  const m = await query(
    `SELECT role FROM group_members WHERE group_id=$1 AND user_id=$2 AND status='active'`,
    [groupId, user.id]);
  return m.rowCount ? m.rows[0].role : null;
}

async function requireRole(user, groupId, allowed) {
  const role = await roleOf(user, groupId);
  if (!role) throw notFound('Guruh topilmadi');
  if (allowed && !allowed.includes(role)) throw forbidden("Bu amal uchun ruxsat yo'q");
  return role;
}

/* ---------- Mini App uchun ---------- */

const COUNTS = `
  (SELECT count(*) FROM group_members m WHERE m.group_id=g.id AND m.status='active' AND m.role='student')::int AS students,
  (SELECT count(*) FROM group_members m WHERE m.group_id=g.id AND m.status='active' AND m.role='teacher')::int AS teachers,
  (SELECT min(l.starts_at) FROM lessons l WHERE l.group_id=g.id AND l.status='planned' AND l.starts_at > now()) AS next_lesson`;

async function listForUser(user) {
  if (user.is_admin) {
    const { rows } = await query(
      `SELECT g.id, g.title, g.status, 'admin' AS my_role,
         (m.user_id IS NOT NULL) AS is_member, m.role AS member_role, ${COUNTS}
       FROM groups g
       LEFT JOIN group_members m ON m.group_id=g.id AND m.user_id=$1 AND m.status='active'
       WHERE g.status <> 'archived'
       ORDER BY (g.status='pending') DESC, g.title`, [user.id]);
    return rows;
  }
  const { rows } = await query(
    `SELECT g.id, g.title, g.status, m.role AS my_role, ${COUNTS}
     FROM groups g JOIN group_members m ON m.group_id=g.id AND m.user_id=$1 AND m.status='active'
     WHERE g.status='active' ORDER BY g.title`,
    [user.id]);
  return rows;
}

async function getDetail(user, id) {
  const role = await requireRole(user, id);
  const g = await query(`SELECT id, title, status, default_amount, default_pay_day FROM groups WHERE id=$1`, [id]);
  const members = await query(
    `SELECT u.id AS user_id, u.first_name, u.last_name, u.username, u.is_admin, m.role, m.joined_at
     FROM group_members m JOIN users u ON u.id=m.user_id
     WHERE m.group_id=$1 AND m.status='active'
     ORDER BY (m.role='teacher') DESC, u.first_name, u.id`,
    [id]);
  const { default_amount, default_pay_day, ...pub } = g.rows[0];
  // Narx faqat adminga ko'rinadi
  return {
    ...pub, my_role: role, my_user_id: user.id, members: members.rows,
    ...(role === 'admin' ? { defaults: { amount: default_amount, payDay: default_pay_day } } : {})
  };
}

async function update(id, { title, status }) {
  const sets = [], vals = [];
  if (title !== undefined) {
    const t = String(title).trim().slice(0, 100);
    if (!t) throw badRequest('Guruh nomi kerak');
    vals.push(t); sets.push(`title=$${vals.length}`);
  }
  if (status !== undefined) {
    if (!['active', 'archived'].includes(status)) throw badRequest("Noto'g'ri holat");
    vals.push(status); sets.push(`status=$${vals.length}`);
  }
  if (!sets.length) throw badRequest("O'zgartirish yo'q");
  vals.push(id);
  const { rowCount } = await query(`UPDATE groups SET ${sets.join(', ')} WHERE id=$${vals.length}`, vals);
  if (!rowCount) throw notFound('Guruh topilmadi');
}

async function setMemberRole(groupId, userId, role) {
  if (!['teacher', 'student'].includes(role)) throw badRequest("Noto'g'ri rol");
  const { rowCount } = await query(
    `UPDATE group_members SET role=$3 WHERE group_id=$1 AND user_id=$2 AND status='active'`,
    [groupId, userId, role]);
  if (!rowCount) throw notFound("A'zo topilmadi");
}

/* ---------- Bot uchun ---------- */

// Bot guruhga qo'shildi. Yangi bo'lsa true qaytaradi (adminga xabar berish uchun).
async function registerChat(chatId, title) {
  const { rows } = await query(
    `INSERT INTO groups(tg_chat_id, title) VALUES ($1, $2)
     ON CONFLICT (tg_chat_id) DO UPDATE SET
       status = CASE WHEN groups.status = 'archived' THEN 'pending' ELSE groups.status END
     RETURNING id, status, (xmax = 0) AS created`,
    [chatId, title || 'Guruh']);
  return rows[0];
}

async function archiveChat(chatId) {
  await query(`UPDATE groups SET status='archived' WHERE tg_chat_id=$1`, [chatId]);
}

const findByChat = async chatId =>
  (await query(`SELECT id, title, status FROM groups WHERE tg_chat_id=$1`, [chatId])).rows[0] || null;

// A'zo guruhga kirdi (yangi yoki qaytdi). Haqiqatan yangi kirish bo'lsa true.
async function addMember(groupId, userId) {
  return withTransaction(async c => {
    const cur = await c.query(`SELECT status FROM group_members WHERE group_id=$1 AND user_id=$2`, [groupId, userId]);
    if (!cur.rowCount) {
      await c.query(`INSERT INTO group_members(group_id, user_id) VALUES ($1,$2)`, [groupId, userId]);
    } else if (cur.rows[0].status === 'left') {
      await c.query(`UPDATE group_members SET status='active', left_at=NULL, joined_at=now() WHERE group_id=$1 AND user_id=$2`, [groupId, userId]);
    } else {
      return false;
    }
    await c.query(`INSERT INTO member_events(group_id, user_id, type) VALUES ($1,$2,'join')`, [groupId, userId]);
    return true;
  });
}

// Guruhda yozgan odam ro'yxatda bo'lmasa, jimgina qo'shib qo'yamiz (kirish voqeasisiz)
async function touchMember(groupId, userId) {
  await query(
    `INSERT INTO group_members(group_id, user_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`,
    [groupId, userId]);
}

async function removeMember(groupId, userId) {
  return withTransaction(async c => {
    const r = await c.query(
      `UPDATE group_members SET status='left', left_at=now()
       WHERE group_id=$1 AND user_id=$2 AND status='active'`, [groupId, userId]);
    if (!r.rowCount) return false;
    await c.query(`INSERT INTO member_events(group_id, user_id, type) VALUES ($1,$2,'leave')`, [groupId, userId]);
    return true;
  });
}

async function tgChatId(groupId) {
  const r = await query(`SELECT tg_chat_id FROM groups WHERE id=$1`, [groupId]);
  return r.rows[0] ? r.rows[0].tg_chat_id : null;
}

module.exports = {
  roleOf, requireRole, listForUser, getDetail, update, setMemberRole,
  registerChat, archiveChat, findByChat, addMember, touchMember, removeMember, tgChatId
};
