const { query } = require('../db/pool');
const { badRequest, notFound } = require('../lib/errors');
const notify = require('../lib/notify');
const { esc } = require('../lib/format');
const settings = require('./settings');
const groups = require('./groups');

const NAME = `concat_ws(' ', u.first_name, u.last_name)`;
const BONUS = { help: "O'zaro yordam", creative: 'Kreativ konspekt', structured: 'Tizimli konspekt', audio: 'Ovozli faollik', manual: "Qo'shimcha ball" };

/* ---- Ballarni yozish ---- */

// Avtomatik ball: amount > 0 bo'lsa yoziladi/yangilanadi, aks holda olib tashlanadi
async function setAuto(groupId, userId, reason, refId, amount, note = null) {
  if (amount > 0) {
    await query(
      `INSERT INTO points(group_id, user_id, amount, reason, ref_id, note) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (group_id, user_id, reason, ref_id) WHERE reason IN ('attendance', 'task', 'streak')
       DO UPDATE SET amount = EXCLUDED.amount, note = EXCLUDED.note`,
      [groupId, userId, amount, reason, refId, note]);
  } else {
    await query(`DELETE FROM points WHERE group_id=$1 AND user_id=$2 AND reason=$3 AND ref_id=$4`, [groupId, userId, reason, refId]);
  }
}

async function balance(groupId, userId) {
  const r = await query(`SELECT COALESCE(sum(amount), 0)::int AS n FROM points WHERE group_id=$1 AND user_id=$2`, [groupId, userId]);
  return r.rows[0].n;
}

// Davomat o'zgardi: o'z vaqtida kelgan +ball, kechikkan/kelmagan ball olmaydi
async function onAttendance(groupId, userId, lessonId, status) {
  const { points } = await settings.get();
  await setAuto(groupId, userId, 'attendance', lessonId, status === 'present' ? points.attendance : 0, 'Darsga o\'z vaqtida kirdi');
  await checkStreak(groupId, userId);
}

// Vazifa baholandi: ball = baho% × vazifa balli; kechikkan topshiriqda yarmi
async function onGrade(assignmentId, userId) {
  const r = (await query(
    `SELECT a.group_id, a.title, s.grade, s.on_time FROM assignment_submissions s JOIN assignments a ON a.id=s.assignment_id
     WHERE s.assignment_id=$1 AND s.user_id=$2`, [assignmentId, userId])).rows[0];
  if (!r) return 0;
  const { points } = await settings.get();
  let pts = r.grade === null ? 0 : Math.round(points.task * r.grade / 100);
  if (!r.on_time) pts = Math.floor(pts / 2);
  await setAuto(r.group_id, userId, 'task', assignmentId, pts, r.title);
  await checkStreak(r.group_id, userId);
  return pts;
}

async function clearTask(assignmentId, userId) {
  const a = (await query(`SELECT group_id FROM assignments WHERE id=$1`, [assignmentId])).rows[0];
  if (a) await setAuto(a.group_id, userId, 'task', assignmentId, 0);
}

/* ---- Uzluksizlik (streak) ---- */

// Dars "to'g'ri" hisoblanadi: qatnashgan va u darsning barcha vazifalarini vaqtida topshirgan
async function lessonRun(groupId, userId) {
  const { rows } = await query(
    `SELECT l.id, a.status AS att,
       (SELECT count(*) FROM assignments x WHERE x.lesson_id=l.id)::int AS total,
       (SELECT count(*) FROM assignments x JOIN assignment_submissions s ON s.assignment_id=x.id AND s.user_id=$2 AND s.on_time
         WHERE x.lesson_id=l.id)::int AS done
     FROM lessons l
     JOIN group_members m ON m.group_id=l.group_id AND m.user_id=$2
     LEFT JOIN attendance a ON a.lesson_id=l.id AND a.user_id=$2
     WHERE l.group_id=$1 AND l.checkin_sent_at IS NOT NULL AND l.status <> 'cancelled' AND l.starts_at >= m.joined_at
     ORDER BY l.starts_at, l.id`, [groupId, userId]);
  return rows.map(r => ({ id: r.id, ok: (r.att === 'present' || r.att === 'late') && r.done >= r.total }));
}

async function checkStreak(groupId, userId) {
  const { points } = await settings.get();
  let run = 0;
  for (const l of await lessonRun(groupId, userId)) {
    run = l.ok ? run + 1 : 0;
    if (run > 0 && run % points.streakLen === 0) await setAuto(groupId, userId, 'streak', l.id, points.streak, `${run} ta dars uzluksiz`);
  }
  return run;
}

async function currentStreak(groupId, userId) {
  let run = 0;
  for (const l of await lessonRun(groupId, userId)) run = l.ok ? run + 1 : 0;
  return run;
}

/* ---- Reyting ---- */

async function leaderboard(groupId, period = 'all') {
  const week = period === 'week' ? `AND p.created_at > now() - interval '7 days'` : '';
  const { rows } = await query(
    `SELECT u.id AS user_id, u.first_name, u.last_name, u.username, COALESCE(sum(p.amount), 0)::int AS points
     FROM group_members m JOIN users u ON u.id = m.user_id
     LEFT JOIN points p ON p.group_id = m.group_id AND p.user_id = m.user_id ${week}
     WHERE m.group_id=$1 AND m.status='active' AND m.role='student'
     GROUP BY u.id ORDER BY points DESC, u.first_name, u.id`, [groupId]);
  let rank = 0;
  return rows.map((r, i) => {
    if (i === 0 || r.points !== rows[i - 1].points) rank = i + 1; // teng ballar bir xil o'rin
    return { ...r, rank };
  });
}

async function groupBoard(user, groupId, period) {
  const role = await groups.requireRole(user, groupId);
  const rows = await leaderboard(groupId, period === 'week' ? 'week' : 'all');
  return { role, myUserId: user.id, rows };
}

// Talabaning o'z profili: har bir guruhdagi ball, o'rin, streak, joker, oxirgi ballar
async function myProfile(user) {
  const gs = (await query(
    `SELECT g.id, g.title FROM groups g JOIN group_members m ON m.group_id=g.id AND m.user_id=$1 AND m.status='active' AND m.role='student'
     WHERE g.status='active' ORDER BY g.title`, [user.id])).rows;
  const cfg = await settings.get();
  const out = [];
  for (const g of gs) {
    const [all, wk] = [await leaderboard(g.id, 'all'), await leaderboard(g.id, 'week')];
    const me = all.find(r => r.user_id === user.id);
    const w = wk.find(r => r.user_id === user.id);
    const history = (await query(
      `SELECT amount, reason, note, created_at FROM points WHERE group_id=$1 AND user_id=$2 ORDER BY created_at DESC, id DESC LIMIT 15`,
      [g.id, user.id])).rows;
    out.push({
      groupId: g.id, title: g.title, points: me ? me.points : 0, rank: me ? me.rank : null, total: all.length,
      weekPoints: w ? w.points : 0, streak: await currentStreak(g.id, user.id), streakLen: cfg.points.streakLen,
      jokerCost: cfg.points.jokerCost, jokers: Math.floor(Math.max(0, me ? me.points : 0) / cfg.points.jokerCost), history
    });
  }
  return out;
}

/* ---- Qo'shimcha ball (ustoz/admin) ---- */

async function bonus(user, groupId, body) {
  await groups.requireRole(user, groupId, ['admin', 'teacher']);
  const category = BONUS[body.category] ? body.category : 'manual';
  const { points } = await settings.get();
  const amount = body.amount === undefined || body.amount === null || body.amount === '' ? (points[category] ?? 5) : Number(body.amount);
  if (!Number.isInteger(amount) || amount < 1 || amount > 100) throw badRequest("Ball 1 dan 100 gacha bo'lishi kerak");
  const userId = Number(body.userId);
  const m = (await query(
    `SELECT u.tg_id, u.bot_started FROM group_members m JOIN users u ON u.id=m.user_id
     WHERE m.group_id=$1 AND m.user_id=$2 AND m.status='active' AND m.role='student'`, [groupId, userId])).rows[0];
  if (!m) throw notFound('Talaba topilmadi');
  const note = String(body.note || '').trim().slice(0, 200) || BONUS[category];
  await query(
    `INSERT INTO points(group_id, user_id, amount, reason, note, created_by) VALUES ($1,$2,$3,$4,$5,$6)`,
    [groupId, userId, amount, category === 'manual' ? 'manual' : category, note, user.id]);
  if (m.bot_started) notify.send(m.tg_id, `🎁 <b>+${amount} ball</b>\n${esc(note)}`);
  return { amount };
}

/* ---- Guruhga reyting e'loni ---- */

function medal(rank) { return rank === 1 ? '🥇' : rank === 2 ? '🥈' : rank === 3 ? '🥉' : `${rank}.`; }

async function announce(groupId) {
  const g = (await query(`SELECT title, tg_chat_id FROM groups WHERE id=$1 AND status='active'`, [groupId])).rows[0];
  if (!g) throw notFound('Faol guruh topilmadi');
  const [week, all] = [await leaderboard(groupId, 'week'), await leaderboard(groupId, 'all')];
  const nm = r => esc([r.first_name, r.last_name].filter(Boolean).join(' ') || 'Nomsiz');
  const topWeek = week.filter(r => r.points > 0).slice(0, 5);
  const lines = [`🏆 <b>${esc(g.title)} — reyting</b>`];
  if (topWeek.length) lines.push('', '<b>Haftaning eng faollari:</b>', ...topWeek.map(r => `${medal(r.rank)} ${nm(r)} — +${r.points}`));
  lines.push('', '<b>Umumiy reyting:</b>', ...all.slice(0, 10).map(r => `${medal(r.rank)} ${nm(r)} — ${r.points} ball`));
  lines.push('', "Ballaringizni Mini App'dagi profilingizdan ko'ring 👇");
  const res = await notify.send(g.tg_chat_id, lines.join('\n'));
  return { sent: !!(res && res.message_id) };
}

async function announceAccess(user, groupId) {
  await groups.requireRole(user, groupId, ['admin', 'teacher']);
  return announce(groupId);
}

module.exports = { setAuto, balance, onAttendance, onGrade, clearTask, checkStreak, currentStreak, leaderboard, groupBoard, myProfile, bonus, announce, announceAccess, BONUS };
