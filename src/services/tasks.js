const { query } = require('../db/pool');
const { badRequest, notFound } = require('../lib/errors');
const notify = require('../lib/notify');
const { esc, formatDay } = require('../lib/format');
const groups = require('./groups');
const settings = require('./settings');
const rating = require('./rating');

const KINDS = { written: 'Yozma mashq', audio: 'Ovozli vazifa', test: 'Test / QuizBot', reading: "Mutolaa / tahlil" };

function fields(body, partial = false) {
  const out = {};
  if (!partial || body.title !== undefined) {
    const title = String(body.title || '').trim().slice(0, 120);
    if (!title) throw badRequest('Vazifa nomi kerak');
    out.title = title;
  }
  if (body.description !== undefined) out.description = String(body.description || '').trim().slice(0, 3000) || null;
  if (body.dueAt !== undefined) {
    if (!body.dueAt) out.due_at = null;
    else { const d = new Date(body.dueAt); if (Number.isNaN(d.getTime())) throw badRequest("Muddat noto'g'ri"); out.due_at = d.toISOString(); }
  }
  if (body.lessonId !== undefined) out.lesson_id = body.lessonId ? Number(body.lessonId) : null;
  if (body.kind !== undefined) { if (!KINDS[body.kind]) throw badRequest("Vazifa turi noto'g'ri"); out.kind = body.kind; }
  if (body.status !== undefined) { if (!['active', 'closed'].includes(body.status)) throw badRequest("Vazifa holati noto'g'ri"); out.status = body.status; }
  return out;
}

async function loadAssignment(id) {
  const a = (await query(`SELECT * FROM assignments WHERE id=$1`, [id])).rows[0];
  if (!a) throw notFound('Vazifa topilmadi');
  return a;
}

// Talaba uchun muddat: joker ishlatilgan bo'lsa muddat hisobga olinmaydi
async function deadlineState(a, userId) {
  const ext = (await query(`SELECT 1 FROM assignment_extensions WHERE assignment_id=$1 AND user_id=$2`, [a.id, userId])).rowCount > 0;
  const late = !!(a.due_at && new Date(a.due_at) < new Date());
  return { extended: ext, late, blocked: late && !ext };
}

async function list(user, groupId) {
  await groups.requireRole(user, groupId);
  const { rows } = await query(
    `SELECT a.id, a.group_id, a.lesson_id, l.title AS lesson_title, a.title, a.description, a.kind, a.due_at, a.status, a.created_at,
            jsonb_array_length(a.files)::int AS files_count,
            (SELECT count(*) FROM assignment_submissions s WHERE s.assignment_id=a.id)::int AS submissions,
            (SELECT count(*) FROM assignment_submissions s WHERE s.assignment_id=a.id AND s.grade IS NOT NULL)::int AS graded,
            (SELECT count(*) FROM group_members m WHERE m.group_id=a.group_id AND m.role='student' AND m.status='active')::int AS students,
            me.id IS NOT NULL AS my_submitted, me.grade AS my_grade, me.on_time AS my_on_time,
            EXISTS (SELECT 1 FROM assignment_extensions e WHERE e.assignment_id=a.id AND e.user_id=$2) AS my_extended
     FROM assignments a
     LEFT JOIN lessons l ON l.id = a.lesson_id
     LEFT JOIN assignment_submissions me ON me.assignment_id=a.id AND me.user_id=$2
     WHERE a.group_id=$1 ORDER BY a.created_at DESC LIMIT 100`, [groupId, user.id]);
  return rows;
}

async function create(user, groupId, body) {
  await groups.requireRole(user, groupId, ['admin', 'teacher']);
  const f = fields(body);
  if (f.lesson_id) {
    const l = await query('SELECT id FROM lessons WHERE id=$1 AND group_id=$2', [f.lesson_id, groupId]);
    if (!l.rowCount) throw badRequest('Dars ushbu guruhga tegishli emas');
  }
  const { rows } = await query(
    `INSERT INTO assignments(group_id, lesson_id, title, description, due_at, kind, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [groupId, f.lesson_id || null, f.title, f.description || null, f.due_at || null, f.kind || 'written', user.id]);
  const a = rows[0];

  const g = (await query(`SELECT tg_chat_id FROM groups WHERE id=$1`, [groupId])).rows[0];
  const due = a.due_at ? `\n⏳ Muddat: ${formatDay(new Date(a.due_at).toLocaleDateString('en-CA', { timeZone: require('../config').tz }))}` : '';
  notify.send(g.tg_chat_id,
    `📝 <b>Yangi vazifa:</b> ${esc(a.title)}\n${KINDS[a.kind]}${due}` +
    (a.description ? `\n\n${esc(a.description.slice(0, 600))}` : '') + `\n\nTopshirish: Mini App → guruh → Vazifalar.`);
  return a;
}

async function update(user, id, body) {
  const a = await loadAssignment(id);
  await groups.requireRole(user, a.group_id, ['admin', 'teacher']);
  const f = fields(body, true); const keys = Object.keys(f);
  if (!keys.length) throw badRequest("O'zgartirish yo'q");
  if (f.lesson_id) {
    const l = await query('SELECT id FROM lessons WHERE id=$1 AND group_id=$2', [f.lesson_id, a.group_id]);
    if (!l.rowCount) throw badRequest('Dars ushbu guruhga tegishli emas');
  }
  const vals = keys.map(k => f[k]); vals.push(id);
  await query(`UPDATE assignments SET ${keys.map((k, i) => `${k}=$${i + 1}`).join(',')} WHERE id=$${vals.length}`, vals);
}

async function remove(user, id) {
  const a = await loadAssignment(id);
  await groups.requireRole(user, a.group_id, ['admin', 'teacher']);
  await query(`DELETE FROM points WHERE group_id=$1 AND reason='task' AND ref_id=$2`, [a.group_id, id]);
  await query('DELETE FROM assignments WHERE id=$1', [id]);
}

async function mySubmission(user, id) {
  const a = await loadAssignment(id);
  await groups.requireRole(user, a.group_id, ['student']);
  const r = await query(
    `SELECT s.id, s.answer, s.files, s.on_time, s.submitted_at, s.grade, s.feedback, s.graded_at,
            (SELECT amount FROM points p WHERE p.group_id=$3 AND p.user_id=$2 AND p.reason='task' AND p.ref_id=$1) AS points
     FROM assignment_submissions s WHERE s.assignment_id=$1 AND s.user_id=$2`, [id, user.id, a.group_id]);
  const d = await deadlineState(a, user.id);
  return { submission: r.rows[0] || null, extended: d.extended, blocked: d.blocked || a.status !== 'active', assignment: { id: a.id, kind: a.kind, files_count: a.files.length } };
}

// Javob yozilganda (yoki bot orqali fayl kelganda) yozuvni yaratadi / yangilaydi; eski baho va ball bekor bo'ladi
async function saveSubmission(a, userId, { answer, addFiles = [], appendAnswer = false }) {
  if (a.status !== 'active') throw badRequest('Vazifa yopilgan');
  const d = await deadlineState(a, userId);
  if (d.blocked) throw badRequest("Topshirish muddati tugagan. Joker ishlatib muddatni uzaytirishingiz mumkin.");
  const cur = (await query(`SELECT answer, files FROM assignment_submissions WHERE assignment_id=$1 AND user_id=$2`, [a.id, userId])).rows[0];
  let text = answer !== undefined ? String(answer || '').trim().slice(0, 10000) : (cur?.answer || '');
  if (appendAnswer && answer) text = [cur?.answer, String(answer).trim()].filter(Boolean).join('\n').slice(0, 10000);
  const files = [...(cur?.files || []), ...addFiles].slice(0, 10);
  if (!text && !files.length) throw badRequest('Javob matnini yozing yoki fayl yuboring');
  await query(
    `INSERT INTO assignment_submissions(assignment_id, user_id, answer, files, on_time) VALUES ($1,$2,$3,$4::jsonb,$5)
     ON CONFLICT (assignment_id, user_id) DO UPDATE SET answer=EXCLUDED.answer, files=EXCLUDED.files, on_time=EXCLUDED.on_time,
       submitted_at=now(), grade=NULL, feedback=NULL, graded_by=NULL, graded_at=NULL`,
    [a.id, userId, text, JSON.stringify(files), !d.late || d.extended]);
  await rating.clearTask(a.id, userId);
  await rating.checkStreak(a.group_id, userId);
  return { files: files.length };
}

async function submit(user, id, body) {
  const a = await loadAssignment(id);
  await groups.requireRole(user, a.group_id, ['student']);
  const answer = String(body.answer || '').trim();
  const cur = (await query(`SELECT jsonb_array_length(files)::int AS n FROM assignment_submissions WHERE assignment_id=$1 AND user_id=$2`, [id, user.id])).rows[0];
  if (!answer && !(cur && cur.n)) throw badRequest('Javob matnini kiriting');
  await saveSubmission(a, user.id, { answer });
  return { ok: true };
}

async function submissions(user, id) {
  const a = await loadAssignment(id);
  await groups.requireRole(user, a.group_id, ['admin', 'teacher']);
  return (await query(
    `SELECT s.id, s.user_id, u.first_name, u.last_name, u.username, s.answer, s.files, s.on_time, s.submitted_at, s.grade, s.feedback, s.graded_at,
            (SELECT amount FROM points p WHERE p.group_id=$2 AND p.user_id=s.user_id AND p.reason='task' AND p.ref_id=$1) AS points
     FROM assignment_submissions s JOIN users u ON u.id=s.user_id
     WHERE s.assignment_id=$1 ORDER BY s.submitted_at`, [id, a.group_id])).rows;
}

async function grade(user, id, userId, body) {
  const a = await loadAssignment(id);
  await groups.requireRole(user, a.group_id, ['admin', 'teacher']);
  const g = Number(body.grade);
  if (!Number.isInteger(g) || g < 0 || g > 100) throw badRequest("Baho 0 dan 100 gacha bo'lishi kerak");
  const feedback = String(body.feedback || '').trim().slice(0, 1000) || null;
  const r = await query(
    `UPDATE assignment_submissions s SET grade=$3, feedback=$4, graded_by=$5, graded_at=now()
     FROM group_members m WHERE s.assignment_id=$1 AND s.user_id=$2 AND m.group_id=$6
     AND m.user_id=s.user_id AND m.role='student' AND m.status='active' RETURNING s.id`,
    [id, userId, g, feedback, user.id, a.group_id]);
  if (!r.rowCount) throw notFound("Talaba topshirig'i topilmadi");
  const points = await rating.onGrade(id, userId);

  const u = (await query(`SELECT tg_id, bot_started FROM users WHERE id=$1`, [userId])).rows[0];
  if (u && u.bot_started) {
    notify.send(u.tg_id, `✅ <b>Vazifangiz baholandi</b>\n${esc(a.title)}\nBaho: <b>${g}/100</b>` + (points ? ` · +${points} ball` : '') + (feedback ? `\n\n💬 ${esc(feedback)}` : ''));
  }
  return { points };
}

// Joker: ball evaziga muddatdan keyin ham topshirish huquqi
async function useJoker(user, id) {
  const a = await loadAssignment(id);
  await groups.requireRole(user, a.group_id, ['student']);
  if (a.status !== 'active') throw badRequest('Vazifa yopilgan');
  const d = await deadlineState(a, user.id);
  if (d.extended) throw badRequest('Joker bu vazifa uchun allaqachon ishlatilgan');
  if (!d.late) throw badRequest('Muddat hali tugamagan, joker kerak emas');
  const { points } = await settings.get();
  if ((await rating.balance(a.group_id, user.id)) < points.jokerCost) throw badRequest(`Joker uchun ${points.jokerCost} ball kerak`);
  await query(`INSERT INTO assignment_extensions(assignment_id, user_id) VALUES ($1,$2)`, [id, user.id]);
  await query(`INSERT INTO points(group_id, user_id, amount, reason, ref_id, note) VALUES ($1,$2,$3,'joker',$4,$5)`,
    [a.group_id, user.id, -points.jokerCost, id, `Joker: ${a.title}`]);
  return { cost: points.jokerCost };
}

// Biriktirilgan fayllarni so'rovchining shaxsiy chatiga yuboradi
async function sendFiles(user, id, ownerId) {
  const a = await loadAssignment(id);
  let files, caption;
  if (ownerId) {
    await groups.requireRole(user, a.group_id, ['admin', 'teacher']);
    const s = (await query(`SELECT s.files, s.answer, u.first_name, u.last_name FROM assignment_submissions s JOIN users u ON u.id=s.user_id
      WHERE s.assignment_id=$1 AND s.user_id=$2`, [id, ownerId])).rows[0];
    if (!s) throw notFound('Topshiriq topilmadi');
    files = s.files; caption = `📎 ${esc([s.first_name, s.last_name].filter(Boolean).join(' '))} — ${esc(a.title)}`;
  } else {
    await groups.requireRole(user, a.group_id);
    files = a.files; caption = `📎 ${esc(a.title)}`;
  }
  if (!files.length) throw badRequest("Biriktirilgan fayl yo'q");
  const first = await notify.send(user.tg_id, caption);
  if (!first || first.blocked || !first.message_id) throw badRequest("Avval botga /start yuboring, so'ng qayta urinib ko'ring");
  for (const f of files) await notify.sendFile(user.tg_id, f);
  return { sent: files.length };
}

module.exports = { KINDS, list, create, update, remove, submissions, mySubmission, submit, grade, useJoker, sendFiles, loadAssignment, saveSubmission };
