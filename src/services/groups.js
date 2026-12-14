const { query, withTransaction } = require('../db/pool');
const { HttpError, badRequest, forbidden, notFound } = require('../lib/errors');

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
  const g = await query(`SELECT id, title, status, tg_chat_id, default_amount, default_pay_day FROM groups WHERE id=$1`, [id]);
  const members = await query(
    `SELECT u.id AS user_id, u.first_name, u.last_name, u.username, u.is_admin, m.role, m.joined_at
     FROM group_members m JOIN users u ON u.id=m.user_id
     WHERE m.group_id=$1 AND m.status='active'
     ORDER BY (m.role='teacher') DESC, u.first_name, u.id`,
    [id]);
  const { default_amount, default_pay_day, tg_chat_id, ...pub } = g.rows[0];
  // Narx faqat adminga ko'rinadi
  return {
    ...pub, my_role: role, my_user_id: user.id, members: members.rows,
    ...(role === 'admin' ? { defaults: { amount: default_amount, payDay: default_pay_day }, chat_id: tg_chat_id } : {})
  };
}

async function update(id, { title, status, chatId }) {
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
  if (chatId !== undefined) {
    vals.push(parseChatId(chatId)); sets.push(`tg_chat_id=$${vals.length}`);
  }
  if (!sets.length) throw badRequest("O'zgartirish yo'q");
  vals.push(id);
  try {
    const { rowCount } = await query(`UPDATE groups SET ${sets.join(', ')} WHERE id=$${vals.length}`, vals);
    if (!rowCount) throw notFound('Guruh topilmadi');
  } catch (e) { throw chatTaken(e); }
}

// Bo'sh bo'lsa null (ulanmagan); aks holda Telegram chat ID (guruhlar uchun odatda -100... bilan boshlanadi)
function parseChatId(v) {
  if (v === null || v === undefined || String(v).trim() === '') return null;
  const t = String(v).trim();
  if (!/^-?\d{5,20}$/.test(t)) throw badRequest("Chat ID raqam bo'lishi kerak (masalan -1001234567890)");
  return t;
}

function chatTaken(e) {
  if (e && e.code === '23505') return new HttpError(409, "Bu Telegram chat boshqa guruhga ulangan");
  return e;
}

async function create({ title, chatId }) {
  const t = String(title || '').trim().slice(0, 100);
  if (!t) throw badRequest('Guruh nomi kerak');
  try {
    const { rows } = await query(
      `INSERT INTO groups(title, tg_chat_id, status) VALUES ($1, $2, 'active') RETURNING id, title, status`,
      [t, parseChatId(chatId)]);
    return rows[0];
  } catch (e) { throw chatTaken(e); }
}

// Guruhni va unga bog'liq hamma narsani (darslar, vazifalar, to'lovlar, ballar) butunlay o'chiradi
async function remove(id) {
  const { rowCount } = await query(`DELETE FROM groups WHERE id=$1`, [id]);
  if (!rowCount) throw notFound('Guruh topilmadi');
}

// Admin qo'lda a'zo qo'shadi: Telegram ID yoki bazada bor foydalanuvchining @username'i bilan
async function addMemberManually(groupId, { tgId, username, role }) {
  if (!['teacher', 'student'].includes(role || 'student')) throw badRequest("Noto'g'ri rol");
  let user;
  const un = String(username || '').trim().replace(/^@/, '');
  const id = String(tgId || '').trim();
  if (id) {
    if (!/^\d{3,15}$/.test(id)) throw badRequest("Telegram ID faqat raqamlardan iborat bo'lishi kerak");
    user = (await query(
      `INSERT INTO users(tg_id, first_name) VALUES ($1, 'Foydalanuvchi')
       ON CONFLICT (tg_id) DO UPDATE SET tg_id=EXCLUDED.tg_id RETURNING id`, [id])).rows[0];
  } else if (un) {
    user = (await query(`SELECT id FROM users WHERE lower(username)=lower($1)`, [un])).rows[0];
    if (!user) throw notFound("Bu @username bilan foydalanuvchi topilmadi. U avval botga /start yozsin yoki Telegram ID kiriting");
  } else throw badRequest('Telegram ID yoki @username kiriting');
  await addMember(groupId, user.id);
  await query(`UPDATE group_members SET role=$3 WHERE group_id=$1 AND user_id=$2`, [groupId, user.id, role || 'student']);
  return { userId: user.id };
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

// Oddiy guruh superguruhga aylanganda Telegram chat ID'ni o'zgartiradi: ma'lumotlarni yangi ID'ga ko'chiramiz
async function migrateChat(oldId, newId) {
  return withTransaction(async c => {
    const old = (await c.query(`SELECT id FROM groups WHERE tg_chat_id=$1`, [oldId])).rows[0];
    if (!old) return false;
    // bot yangi chatni allaqachon alohida guruh qilib yozib qo'ygan bo'lishi mumkin: a'zolarini oldingisiga qo'shamiz
    const dup = (await c.query(`SELECT id, status FROM groups WHERE tg_chat_id=$1 AND id<>$2`, [newId, old.id])).rows[0];
    if (dup) {
      await c.query(
        `INSERT INTO group_members(group_id, user_id, role, status, joined_at)
         SELECT $1, user_id, role, status, joined_at FROM group_members WHERE group_id=$2
         ON CONFLICT (group_id, user_id) DO NOTHING`, [old.id, dup.id]);
      if (dup.status === 'pending') await c.query(`DELETE FROM groups WHERE id=$1`, [dup.id]);
      else await c.query(`UPDATE groups SET tg_chat_id=NULL WHERE id=$1`, [dup.id]); // ma'lumotli bo'lsa o'chirmaymiz, faqat ajratamiz
    }
    // eski chatdan chiqib ketish (bot «chiqarildi» hodisasi) guruhni arxivlab qo'ygan bo'lishi mumkin
    await c.query(`UPDATE groups SET tg_chat_id=$2, status=CASE WHEN status='archived' THEN 'active' ELSE status END WHERE id=$1`, [old.id, newId]);
    return true;
  });
}

// Guruhda «men shu guruhdaman» tugmasi orqali ro'yxatga olinish
async function enrollFromChat(chatId, userId) {
  const g = await findByChat(chatId);
  if (!g || g.status === 'archived') return null;
  await addMember(g.id, userId);
  return g;
}

// Admin bir nechta a'zoni birdan qo'shadi (har qatorda Telegram ID yoki @username)
async function addMembersBulk(groupId, items, role) {
  const done = [], failed = [];
  for (const raw of items) {
    const v = String(raw).trim();
    if (!v) continue;
    try {
      await addMemberManually(groupId, /^\d+$/.test(v) ? { tgId: v, role } : { username: v, role });
      done.push(v);
    } catch (e) { failed.push({ item: v, error: e.message }); }
  }
  return { added: done.length, failed };
}

async function tgChatId(groupId) {
  const r = await query(`SELECT tg_chat_id FROM groups WHERE id=$1`, [groupId]);
  return r.rows[0] ? r.rows[0].tg_chat_id : null;
}

module.exports = {
  roleOf, requireRole, listForUser, getDetail, update, setMemberRole, create, remove, addMemberManually, addMembersBulk, migrateChat, enrollFromChat,
  registerChat, archiveChat, findByChat, addMember, touchMember, removeMember, tgChatId
};
