const { query } = require('../db/pool');
const { badRequest, notFound } = require('../lib/errors');
const users = require('./users');
const groups = require('./groups');
const rating = require('./rating');

const LATE_AFTER_MIN = 15;     // dars boshlanganidan keyin shuncha daqiqadan so'ng bosilsa "kechikdi"
const WINDOW_HOURS = 4;        // tugma shuncha soat ishlaydi

const STUDENTS_SQL = `
  SELECT u.id AS user_id, u.first_name, u.last_name, u.username, a.status, a.source, a.marked_at
  FROM group_members m JOIN users u ON u.id = m.user_id
  LEFT JOIN attendance a ON a.lesson_id = $1 AND a.user_id = u.id
  WHERE m.group_id = $2 AND m.status = 'active' AND m.role = 'student'
  ORDER BY u.first_name, u.id`;

async function lessonRow(lessonId) {
  const r = await query(
    `SELECT id, group_id, title, starts_at, status, checkin_sent_at FROM lessons WHERE id=$1`, [lessonId]);
  if (!r.rowCount) throw notFound('Dars topilmadi');
  return r.rows[0];
}

async function forLesson(lessonId) {
  const lesson = await lessonRow(lessonId);
  const students = (await query(STUDENTS_SQL, [lessonId, lesson.group_id])).rows;
  return { lesson, students };
}

// Ustoz/admin qo'lda belgilaydi (status=null bo'lsa belgini olib tashlaydi)
async function mark(lessonId, userId, status, byUserId) {
  const lesson = await lessonRow(lessonId);
  const m = await query(
    `SELECT 1 FROM group_members WHERE group_id=$1 AND user_id=$2 AND status='active' AND role='student'`,
    [lesson.group_id, userId]);
  if (!m.rowCount) throw notFound('Talaba topilmadi');

  if (status === null) {
    await query(`DELETE FROM attendance WHERE lesson_id=$1 AND user_id=$2`, [lessonId, userId]);
    await rating.onAttendance(lesson.group_id, userId, lessonId, null);
    return;
  }
  if (!['present', 'late', 'absent'].includes(status)) throw badRequest("Noto'g'ri holat");
  await query(
    `INSERT INTO attendance(lesson_id, user_id, status, source, marked_by) VALUES ($1,$2,$3,'teacher',$4)
     ON CONFLICT (lesson_id, user_id) DO UPDATE SET status=EXCLUDED.status, source='teacher', marked_by=EXCLUDED.marked_by, marked_at=now()`,
    [lessonId, userId, status, byUserId]);
  await rating.onAttendance(lesson.group_id, userId, lessonId, status);
}

/* Guruhdagi "Darsdaman" tugmasi bosildi. Foydalanuvchiga ko'rsatiladigan javob matnini qaytaradi. */
async function checkin({ lessonId, chatId, tgUser }) {
  const r = await query(
    `SELECT l.id, l.group_id, l.starts_at, l.status, l.checkin_sent_at, g.tg_chat_id,
            now() > l.starts_at + make_interval(mins => $2) AS is_late,
            now() > l.starts_at + make_interval(hours => $3) AS closed
     FROM lessons l JOIN groups g ON g.id = l.group_id WHERE l.id=$1`,
    [lessonId, LATE_AFTER_MIN, WINDOW_HOURS]);
  const l = r.rows[0];
  if (!l || String(l.tg_chat_id) !== String(chatId)) return "Bu dars topilmadi";
  if (l.status === 'cancelled') return 'Dars bekor qilingan';
  if (l.closed) return 'Davomat yopilgan, ustozga murojaat qiling';

  const user = await users.upsertFromTelegram(tgUser);
  await groups.touchMember(l.group_id, user.id);
  const role = (await query(
    `SELECT role FROM group_members WHERE group_id=$1 AND user_id=$2 AND status='active'`, [l.group_id, user.id])).rows[0]?.role;
  if (role === 'teacher') return 'Siz ustozsiz, davomat talabalar uchun';

  const ins = await query(
    `INSERT INTO attendance(lesson_id, user_id, status, source) VALUES ($1,$2,$3,'button')
     ON CONFLICT (lesson_id, user_id) DO NOTHING RETURNING status`,
    [lessonId, user.id, l.is_late ? 'late' : 'present']);
  if (!ins.rowCount) return 'Davomatingiz allaqachon belgilangan';
  if (role === 'student') await rating.onAttendance(l.group_id, user.id, lessonId, l.is_late ? 'late' : 'present');
  return l.is_late ? "Belgilandi (kechikib kirdingiz) ✅" : 'Belgilandi ✅ Dars mobaynida omad!';
}

module.exports = { forLesson, mark, checkin };
