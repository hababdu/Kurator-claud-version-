const { query } = require('../db/pool');
const { badRequest, notFound } = require('../lib/errors');
const { formatDateTime, esc } = require('../lib/format');
const notify = require('../lib/notify');
const groups = require('./groups');

const STATUSES = ['planned', 'done', 'cancelled'];

function parseFields({ title, topic, startsAt, status }, partial) {
  const out = {};
  if (!partial || title !== undefined) {
    const t = String(title || '').trim().slice(0, 100);
    if (!t) throw badRequest('Dars nomi kerak');
    out.title = t;
  }
  if (topic !== undefined) out.topic = String(topic || '').trim().slice(0, 300) || null;
  if (!partial || startsAt !== undefined) {
    const d = new Date(startsAt);
    if (!startsAt || isNaN(d)) throw badRequest("Dars vaqti noto'g'ri");
    out.starts_at = d.toISOString();
  }
  if (status !== undefined) {
    if (!STATUSES.includes(status)) throw badRequest("Noto'g'ri holat");
    out.status = status;
  }
  return out;
}

const list = async groupId =>
  (await query(
    `SELECT l.id, l.title, l.topic, l.starts_at, l.status, l.checkin_sent_at,
            (SELECT count(*) FROM attendance a WHERE a.lesson_id = l.id AND a.status IN ('present','late'))::int AS attended
     FROM lessons l WHERE l.group_id=$1 ORDER BY l.starts_at DESC, l.id DESC LIMIT 200`, [groupId])).rows;

async function create(groupId, user, body) {
  const f = parseFields(body, false);
  const g = await query(`SELECT status, tg_chat_id FROM groups WHERE id=$1`, [groupId]);
  if (!g.rowCount) throw notFound('Guruh topilmadi');
  if (g.rows[0].status !== 'active') throw badRequest('Guruh hali faollashtirilmagan');

  const { rows } = await query(
    `INSERT INTO lessons(group_id, title, topic, starts_at, created_by)
     VALUES ($1,$2,$3,$4,$5) RETURNING id, title, topic, starts_at, status`,
    [groupId, f.title, f.topic || null, f.starts_at, user.id]);

  const l = rows[0];
  notify.send(g.rows[0].tg_chat_id,
    `📚 <b>Yangi dars:</b> ${esc(l.title)}\n🕒 ${formatDateTime(l.starts_at)}` + (l.topic ? `\n📝 ${esc(l.topic)}` : ''));
  return l;
}

// Darsni topib, foydalanuvchi shu guruhni boshqara olishini tekshiradi
async function loadForManage(user, lessonId) {
  const r = await query(`SELECT id, group_id FROM lessons WHERE id=$1`, [lessonId]);
  if (!r.rowCount) throw notFound('Dars topilmadi');
  await groups.requireRole(user, r.rows[0].group_id, ['admin', 'teacher']);
  return r.rows[0];
}

async function update(user, lessonId, body) {
  await loadForManage(user, lessonId);
  const f = parseFields(body, true);
  const keys = Object.keys(f);
  if (!keys.length) throw badRequest("O'zgartirish yo'q");
  const vals = keys.map(k => f[k]);
  vals.push(lessonId);
  await query(`UPDATE lessons SET ${keys.map((k, i) => `${k}=$${i + 1}`).join(', ')} WHERE id=$${vals.length}`, vals);
}

async function remove(user, lessonId) {
  await loadForManage(user, lessonId);
  await query(`DELETE FROM lessons WHERE id=$1`, [lessonId]);
}

module.exports = { list, create, update, remove, loadForManage };
