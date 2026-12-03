const { query, withTransaction } = require('../db/pool');
const { badRequest, notFound } = require('../lib/errors');
const dates = require('../lib/dates');
const { formatDay, esc } = require('../lib/format');
const notify = require('../lib/notify');
const groups = require('./groups');

const NAME = `concat_ws(' ', u.first_name, u.last_name)`;

async function create(user, body) {
  const title = String(body.title || '').trim().slice(0, 100);
  if (!title) throw badRequest('Chellenj nomi kerak');
  const description = String(body.description || '').trim().slice(0, 1000) || null;
  const points = Number(body.points);
  if (!Number.isInteger(points) || points < 1 || points > 1000) throw badRequest("Ball 1 dan 1000 gacha bo'lishi kerak");
  let maxWinners = null;
  if (body.maxWinners !== undefined && body.maxWinners !== null && body.maxWinners !== '') {
    maxWinners = Number(body.maxWinners);
    if (!Number.isInteger(maxWinners) || maxWinners < 1 || maxWinners > 100) throw badRequest("G'oliblar soni 1 dan 100 gacha");
  }
  const deadline = body.deadline || null;
  if (deadline && !dates.isValid(deadline)) throw badRequest("Muddat sanasi noto'g'ri");

  const active = (await query(`SELECT id, title, tg_chat_id FROM groups WHERE status='active'`)).rows;
  const wanted = body.groupIds === 'all' ? active : active.filter(g => (body.groupIds || []).includes(g.id));
  if (!wanted.length) throw badRequest('Kamida bitta guruh tanlang');

  const id = await withTransaction(async c => {
    const ch = (await c.query(
      `INSERT INTO challenges(title, description, points, max_winners, deadline, created_by) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
      [title, description, points, maxWinners, deadline, user.id])).rows[0];
    for (const g of wanted) await c.query(`INSERT INTO challenge_groups(challenge_id, group_id) VALUES ($1,$2)`, [ch.id, g.id]);
    return ch.id;
  });

  const text = `🏆 <b>Yangi chellenj:</b> ${esc(title)}\n` + (description ? `${esc(description)}\n` : '') +
    `\n🎯 G'olib: +${points} ball` + (maxWinners ? ` (${maxWinners} tagacha g'olib)` : '') +
    (deadline ? `\n⏳ Muddat: ${formatDay(deadline)}` : '') + `\n\nChellenjni guruh ustozi o'tkazadi.`;
  for (const g of wanted) notify.send(g.tg_chat_id, text);
  return { id };
}

async function list(user) {
  const { rows } = await query(
    `SELECT ch.id, ch.title, ch.points, ch.max_winners, ch.deadline, ch.status, ch.created_at,
       (SELECT count(*) FROM challenge_groups x WHERE x.challenge_id = ch.id)::int AS groups_total,
       (SELECT count(*) FROM challenge_groups x WHERE x.challenge_id = ch.id AND x.status = 'finished')::int AS groups_finished,
       (SELECT count(*) FROM challenge_winners w WHERE w.challenge_id = ch.id)::int AS winners
     FROM challenges ch
     WHERE $1::boolean OR EXISTS (
       SELECT 1 FROM challenge_groups cg JOIN group_members m ON m.group_id = cg.group_id AND m.user_id = $2 AND m.status = 'active'
       WHERE cg.challenge_id = ch.id)
     ORDER BY (ch.status = 'active') DESC, ch.created_at DESC LIMIT 100`,
    [user.is_admin, user.id]);
  return rows;
}

async function detail(user, id) {
  const ch = (await query(
    `SELECT id, title, description, points, max_winners, deadline, status FROM challenges WHERE id=$1`, [id])).rows[0];
  if (!ch) throw notFound('Chellenj topilmadi');

  const gs = (await query(
    `SELECT cg.group_id, g.title, cg.status,
            CASE WHEN $2::boolean THEN 'admin' ELSE m.role END AS my_role
     FROM challenge_groups cg JOIN groups g ON g.id = cg.group_id
     LEFT JOIN group_members m ON m.group_id = cg.group_id AND m.user_id = $3 AND m.status = 'active'
     WHERE cg.challenge_id = $1 AND ($2::boolean OR m.user_id IS NOT NULL)
     ORDER BY g.title`, [id, user.is_admin, user.id])).rows;
  if (!gs.length) throw notFound('Chellenj topilmadi');

  const winners = (await query(
    `SELECT w.group_id, w.user_id, ${NAME} AS name, w.points
     FROM challenge_winners w JOIN users u ON u.id = w.user_id
     WHERE w.challenge_id = $1 ORDER BY w.awarded_at`, [id])).rows;
  return {
    ...ch,
    groups: gs.map(g => ({ ...g, winners: winners.filter(w => w.group_id === g.group_id) }))
  };
}

// Ustoz (yoki admin) o'z guruhida g'oliblarni belgilaydi
async function award(user, challengeId, groupId, userIds) {
  await groups.requireRole(user, groupId, ['admin', 'teacher']);
  if (!Array.isArray(userIds) || !userIds.length || userIds.length > 50) throw badRequest("G'oliblarni tanlang");
  const ids = [...new Set(userIds.map(Number))];
  if (ids.some(n => !Number.isInteger(n) || n <= 0)) throw badRequest("Noto'g'ri talaba");

  const result = await withTransaction(async c => {
    const r = await c.query(
      `SELECT ch.points, ch.max_winners, ch.title, ch.status AS ch_status, cg.status AS cg_status, g.tg_chat_id
       FROM challenges ch JOIN challenge_groups cg ON cg.challenge_id = ch.id AND cg.group_id = $2
       JOIN groups g ON g.id = cg.group_id WHERE ch.id = $1 FOR UPDATE OF cg`, [challengeId, groupId]);
    if (!r.rowCount) throw notFound('Chellenj topilmadi');
    const ch = r.rows[0];
    if (ch.ch_status !== 'active' || ch.cg_status !== 'open') throw badRequest('Bu chellenj yakunlangan');

    const valid = (await c.query(
      `SELECT u.id, ${NAME} AS name FROM group_members m JOIN users u ON u.id = m.user_id
       WHERE m.group_id = $1 AND m.status = 'active' AND m.role = 'student' AND u.id = ANY($2::int[])`, [groupId, ids])).rows;
    if (valid.length !== ids.length) throw badRequest('Faqat guruh talabalarini tanlash mumkin');

    const already = new Set((await c.query(
      `SELECT user_id FROM challenge_winners WHERE challenge_id=$1 AND group_id=$2`, [challengeId, groupId])).rows.map(x => x.user_id));
    const fresh = valid.filter(v => !already.has(v.id));
    if (ch.max_winners && already.size + fresh.length > ch.max_winners)
      throw badRequest(`Bu chellenjda eng ko'pi bilan ${ch.max_winners} ta g'olib bo'ladi`);

    for (const w of fresh) {
      await c.query(
        `INSERT INTO challenge_winners(challenge_id, group_id, user_id, points, awarded_by) VALUES ($1,$2,$3,$4,$5)`,
        [challengeId, groupId, w.id, ch.points, user.id]);
      await c.query(
        `INSERT INTO points(group_id, user_id, amount, reason, ref_id, note, created_by) VALUES ($1,$2,$3,'challenge',$4,$5,$6)`,
        [groupId, w.id, ch.points, challengeId, ch.title, user.id]);
    }
    return { fresh, ch };
  });

  if (result.fresh.length) {
    notify.send(result.ch.tg_chat_id,
      `🏆 <b>${esc(result.ch.title)}</b> g'oliblari:\n` + result.fresh.map(w => `• ${esc(w.name)}`).join('\n') +
      `\n\nHar biriga +${result.ch.points} ball. Tabriklaymiz! 🎉`);
  }
  return { awarded: result.fresh.length };
}

async function removeWinner(user, challengeId, groupId, userId) {
  await groups.requireRole(user, groupId, ['admin', 'teacher']);
  await withTransaction(async c => {
    const r = await c.query(
      `DELETE FROM challenge_winners WHERE challenge_id=$1 AND group_id=$2 AND user_id=$3`, [challengeId, groupId, userId]);
    if (!r.rowCount) throw notFound("G'olib topilmadi");
    await c.query(
      `DELETE FROM points WHERE id = (SELECT id FROM points WHERE group_id=$1 AND user_id=$2 AND reason='challenge' AND ref_id=$3
                                      ORDER BY id DESC LIMIT 1)`, [groupId, userId, challengeId]);
  });
}

// Guruhdagi ustoz chellenjni yakunlaydi; hamma guruh yakunlasa chellenj yopiladi
async function finishGroup(user, challengeId, groupId) {
  await groups.requireRole(user, groupId, ['admin', 'teacher']);
  await withTransaction(async c => {
    const r = await c.query(
      `UPDATE challenge_groups SET status='finished', finished_at=now()
       WHERE challenge_id=$1 AND group_id=$2 AND status='open'`, [challengeId, groupId]);
    if (!r.rowCount) throw notFound('Ochiq chellenj topilmadi');
    await c.query(
      `UPDATE challenges SET status='closed'
       WHERE id=$1 AND NOT EXISTS (SELECT 1 FROM challenge_groups WHERE challenge_id=$1 AND status='open')`, [challengeId]);
  });
}

async function close(challengeId) {
  const r = await query(`UPDATE challenges SET status='closed' WHERE id=$1 AND status='active'`, [challengeId]);
  if (!r.rowCount) throw notFound('Faol chellenj topilmadi');
}

module.exports = { create, list, detail, award, removeWinner, finishGroup, close };
