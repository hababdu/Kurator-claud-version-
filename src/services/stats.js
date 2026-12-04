const { query } = require('../db/pool');
const { notFound } = require('../lib/errors');
const dates = require('../lib/dates');
const settings = require('./settings');

const MIN_LESSONS_FOR_ATTENDANCE = 3;

// Faollik darajasi: oxirgi 30 kundagi xabar + reaksiyalar soni bo'yicha
function levelOf(acts) {
  if (acts === 0) return 'none';
  if (acts < 10) return 'low';
  if (acts < 40) return 'medium';
  return 'high';
}

const METRICS_SQL = `
WITH s AS (
  SELECT m.group_id, m.user_id, m.joined_at, g.title AS group_title
  FROM group_members m JOIN groups g ON g.id = m.group_id AND g.status = 'active'
  WHERE m.status = 'active' AND m.role = 'student'
    AND ($2::int IS NULL OR m.group_id = $2) AND ($3::int IS NULL OR m.user_id = $3)
),
att AS (
  SELECT s.group_id, s.user_id, count(l.id)::int AS lessons,
         count(a.user_id) FILTER (WHERE a.status IN ('present', 'late'))::int AS attended
  FROM s JOIN lessons l ON l.group_id = s.group_id AND l.checkin_sent_at IS NOT NULL
                        AND l.status <> 'cancelled' AND l.starts_at >= s.joined_at
  LEFT JOIN attendance a ON a.lesson_id = l.id AND a.user_id = s.user_id
  GROUP BY s.group_id, s.user_id
),
act AS (
  SELECT a.group_id, a.user_id, max(a.day) AS last_day,
         COALESCE(sum(a.messages) FILTER (WHERE a.day > $1::date - 30), 0)::int AS msgs,
         COALESCE(sum(a.reactions) FILTER (WHERE a.day > $1::date - 30), 0)::int AS reacts
  FROM member_activity a JOIN s ON s.group_id = a.group_id AND s.user_id = a.user_id
  GROUP BY a.group_id, a.user_id
),
pay AS (
  SELECT c.group_id, c.user_id,
         count(*) FILTER (WHERE c.paid_at IS NULL AND c.due_date < $1::date)::int AS overdue_n,
         COALESCE(sum(c.amount) FILTER (WHERE c.paid_at IS NULL AND c.due_date < $1::date), 0)::bigint AS overdue_sum
  FROM charges c JOIN s ON s.group_id = c.group_id AND s.user_id = c.user_id
  GROUP BY c.group_id, c.user_id
),
pts AS (
  SELECT p.group_id, p.user_id, sum(p.amount)::int AS points
  FROM points p JOIN s ON s.group_id = p.group_id AND s.user_id = p.user_id
  GROUP BY p.group_id, p.user_id
)
SELECT s.group_id, s.group_title, s.user_id, s.joined_at,
       u.first_name, u.last_name, u.username, u.bot_started,
       COALESCE(att.lessons, 0) AS lessons, COALESCE(att.attended, 0) AS attended,
       act.last_day, COALESCE(act.msgs, 0) AS msgs, COALESCE(act.reacts, 0) AS reacts,
       COALESCE(pay.overdue_n, 0) AS overdue_n, COALESCE(pay.overdue_sum, 0)::bigint AS overdue_sum,
       COALESCE(pts.points, 0) AS points
FROM s JOIN users u ON u.id = s.user_id
LEFT JOIN att USING (group_id, user_id) LEFT JOIN act USING (group_id, user_id)
LEFT JOIN pay USING (group_id, user_id) LEFT JOIN pts USING (group_id, user_id)`;

function shape(r, cfg, today) {
  const acts = r.msgs + r.reacts;
  const attendancePct = r.lessons >= MIN_LESSONS_FOR_ATTENDANCE ? Math.round((r.attended / r.lessons) * 100) : null;
  const idleDays = r.last_day ? dates.diffDays(today, r.last_day) : null;
  const memberDays = Math.floor((Date.now() - new Date(r.joined_at).getTime()) / 864e5);

  const flags = [];
  if (attendancePct !== null && attendancePct < cfg.attMin) flags.push('attendance');
  if (memberDays >= cfg.inactiveDays && (idleDays === null || idleDays >= cfg.inactiveDays)) flags.push('inactive');
  if (r.overdue_n > 0) flags.push('overdue');

  return {
    groupId: r.group_id, groupTitle: r.group_title, userId: r.user_id,
    firstName: r.first_name, lastName: r.last_name, username: r.username, botStarted: r.bot_started,
    joinedAt: r.joined_at,
    lessons: r.lessons, attended: r.attended, attendancePct,
    messages30: r.msgs, reactions30: r.reacts, activityLevel: levelOf(acts),
    lastActiveDay: r.last_day, idleDays,
    overdueCount: r.overdue_n, overdueSum: Number(r.overdue_sum),
    points: r.points, flags
  };
}

async function metrics({ groupId = null, userId = null } = {}) {
  const [cfg, today] = [await settings.get(), dates.today()];
  const { rows } = await query(METRICS_SQL, [today, groupId, userId]);
  return rows.map(r => shape(r, cfg, today));
}

// E'tibor kerak bo'lgan talabalar: ko'p belgi, keyin katta qarz bo'yicha
async function atRisk() {
  return (await metrics())
    .filter(m => m.flags.length > 0)
    .sort((a, b) => b.flags.length - a.flags.length || b.overdueSum - a.overdueSum);
}

// Admin uchun bitta talabaning to'liq sahifasi
async function studentDetail(groupId, userId) {
  const mem = await query(
    `SELECT m.role, m.status, m.joined_at, m.left_at, g.title AS group_title, g.default_amount, g.default_pay_day,
            u.first_name, u.last_name, u.username, u.bot_started
     FROM group_members m JOIN groups g ON g.id = m.group_id JOIN users u ON u.id = m.user_id
     WHERE m.group_id=$1 AND m.user_id=$2`, [groupId, userId]);
  if (!mem.rowCount) throw notFound('A\'zo topilmadi');
  const m = mem.rows[0];

  const [metric] = m.role === 'student' && m.status === 'active' ? await metrics({ groupId, userId }) : [null];
  const events = await query(
    `SELECT type, created_at FROM member_events WHERE group_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT 20`, [groupId, userId]);
  const lessons = await query(
    `SELECT l.id, l.title, l.starts_at, a.status, a.source
     FROM lessons l LEFT JOIN attendance a ON a.lesson_id = l.id AND a.user_id = $2
     WHERE l.group_id = $1 AND l.checkin_sent_at IS NOT NULL AND l.status <> 'cancelled' AND l.starts_at >= $3
     ORDER BY l.starts_at DESC LIMIT 10`, [groupId, userId, m.joined_at]);
  const charges = await query(
    `SELECT c.id, c.title, c.amount, c.due_date, c.paid_at, c.note,
            CASE WHEN c.paid_at IS NOT NULL THEN 'paid' WHEN c.due_date < $3::date THEN 'overdue' ELSE 'upcoming' END AS status
     FROM charges c WHERE c.group_id=$1 AND c.user_id=$2 ORDER BY c.due_date DESC LIMIT 30`, [groupId, userId, dates.today()]);
  const plan = await query(`SELECT kind, amount, pay_day FROM payment_plans WHERE group_id=$1 AND user_id=$2`, [groupId, userId]);

  const history = (await query(
    `SELECT amount, reason, note, created_at FROM points WHERE group_id=$1 AND user_id=$2 ORDER BY created_at DESC, id DESC LIMIT 15`,
    [groupId, userId])).rows;
  const tasks = (await query(
    `SELECT a.id, a.title, s.grade, s.on_time, s.submitted_at
     FROM assignments a LEFT JOIN assignment_submissions s ON s.assignment_id=a.id AND s.user_id=$2
     WHERE a.group_id=$1 ORDER BY a.created_at DESC LIMIT 10`, [groupId, userId])).rows;

  return {
    history, tasks,
    member: {
      userId, groupId, groupTitle: m.group_title, role: m.role, status: m.status,
      joinedAt: m.joined_at, leftAt: m.left_at,
      firstName: m.first_name, lastName: m.last_name, username: m.username, botStarted: m.bot_started
    },
    groupDefaults: { amount: m.default_amount, payDay: m.default_pay_day },
    metrics: metric || null,
    events: events.rows,
    lessons: lessons.rows,
    charges: charges.rows,
    plan: plan.rows[0] || null
  };
}

// Dashboard raqamlari
async function overview() {
  const today = dates.today();
  const g = await query(
    `SELECT count(*) FILTER (WHERE status='active')::int AS active, count(*) FILTER (WHERE status='pending')::int AS pending FROM groups`);
  const st = await query(
    `SELECT count(DISTINCT m.user_id)::int AS n FROM group_members m JOIN groups g ON g.id=m.group_id AND g.status='active'
     WHERE m.status='active' AND m.role='student'`);
  const lessonsToday = await query(
    `SELECT count(*)::int AS n FROM lessons l JOIN groups g ON g.id=l.group_id AND g.status='active'
     WHERE l.status <> 'cancelled' AND (l.starts_at AT TIME ZONE $1)::date = $2::date`, [require('../config').tz, today]);
  const ch = await query(`SELECT count(*)::int AS n FROM challenges WHERE status='active'`);
  return {
    groupsActive: g.rows[0].active, groupsPending: g.rows[0].pending,
    students: st.rows[0].n, lessonsToday: lessonsToday.rows[0].n, challengesActive: ch.rows[0].n
  };
}

module.exports = { metrics, atRisk, studentDetail, overview };
