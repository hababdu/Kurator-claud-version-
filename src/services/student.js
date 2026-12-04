const { query } = require('../db/pool');
const notify = require('../lib/notify');
const stats = require('./stats');
const payments = require('./payments');

// Talabaning bosh sahifasi: keyingi darslar, muddatlar, davomat, o'z to'lovlari
async function overview(user) {
  const lessons = (await query(
    `SELECT l.id, l.title, l.starts_at, g.id AS group_id, g.title AS group_title
     FROM lessons l JOIN groups g ON g.id=l.group_id AND g.status='active'
     JOIN group_members m ON m.group_id=g.id AND m.user_id=$1 AND m.role='student' AND m.status='active'
     WHERE l.status='planned' AND l.starts_at > now() ORDER BY l.starts_at LIMIT 3`, [user.id])).rows;

  const deadlines = (await query(
    `SELECT a.id, a.title, a.kind, a.due_at, a.group_id, g.title AS group_title,
            a.due_at < now() AS overdue,
            EXISTS (SELECT 1 FROM assignment_extensions e WHERE e.assignment_id=a.id AND e.user_id=$1) AS extended
     FROM assignments a JOIN groups g ON g.id=a.group_id AND g.status='active'
     JOIN group_members m ON m.group_id=a.group_id AND m.user_id=$1 AND m.role='student' AND m.status='active'
     WHERE a.status='active' AND a.due_at IS NOT NULL AND a.due_at > now() - interval '7 days'
       AND NOT EXISTS (SELECT 1 FROM assignment_submissions s WHERE s.assignment_id=a.id AND s.user_id=$1)
     ORDER BY a.due_at LIMIT 6`, [user.id])).rows;

  const attendance = (await stats.metrics({ userId: user.id })).map(m => ({
    groupId: m.groupId, groupTitle: m.groupTitle, lessons: m.lessons, attended: m.attended, pct: m.attendancePct
  }));
  const recent = (await query(
    `SELECT l.id, l.title, l.starts_at, a.status, g.title AS group_title
     FROM lessons l JOIN groups g ON g.id=l.group_id AND g.status='active'
     JOIN group_members m ON m.group_id=g.id AND m.user_id=$1 AND m.role='student' AND m.status='active'
     LEFT JOIN attendance a ON a.lesson_id=l.id AND a.user_id=$1
     WHERE l.checkin_sent_at IS NOT NULL AND l.status <> 'cancelled' AND l.starts_at >= m.joined_at
     ORDER BY l.starts_at DESC LIMIT 6`, [user.id])).rows;

  const [overdue, upcoming] = [await payments.listCharges({ status: 'overdue', userId: user.id }),
    await payments.listCharges({ status: 'upcoming', userId: user.id })];

  return {
    botStarted: !!user.bot_started, botUsername: notify.getBotUsername(),
    lessons, deadlines, attendance, recent,
    payments: { overdue, upcoming: upcoming.slice(0, 3) }
  };
}

module.exports = { overview };
