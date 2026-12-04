const { query } = require('../db/pool');
const config = require('../config');
const stats = require('./stats');

async function teacherOverview(userId) {
  const { rows } = await query(
    `WITH my_groups AS (
       SELECT g.id, g.title
       FROM groups g JOIN group_members m ON m.group_id=g.id
       WHERE m.user_id=$1 AND m.role='teacher' AND m.status='active' AND g.status='active'
     ),
     today_lessons AS (
       SELECT l.id, l.group_id, l.title, l.topic, l.starts_at, l.status,
              count(m.user_id) FILTER (WHERE m.role='student' AND m.status='active')::int AS students,
              count(a.user_id) FILTER (WHERE a.status IN ('present','late'))::int AS attended,
              count(a.user_id) FILTER (WHERE a.status='absent')::int AS absent,
              count(a.user_id)::int AS marked
       FROM lessons l JOIN my_groups g ON g.id=l.group_id
       LEFT JOIN group_members m ON m.group_id=l.group_id
       LEFT JOIN attendance a ON a.lesson_id=l.id AND a.user_id=m.user_id
       WHERE l.status <> 'cancelled'
         AND timezone($2, l.starts_at)::date = timezone($2, now())::date
       GROUP BY l.id
     )
     SELECT
       (SELECT count(*)::int FROM my_groups) AS groups_count,
       (SELECT count(*)::int FROM group_members m JOIN my_groups g ON g.id=m.group_id
          WHERE m.role='student' AND m.status='active') AS students_count,
       COALESCE((SELECT json_agg(json_build_object(
         'id', t.id, 'groupId', t.group_id, 'groupTitle', g.title,
         'title', t.title, 'topic', t.topic, 'startsAt', t.starts_at,
         'status', t.status, 'students', t.students, 'attended', t.attended,
         'absent', t.absent, 'marked', t.marked
       ) ORDER BY t.starts_at) FROM today_lessons t JOIN my_groups g ON g.id=t.group_id), '[]'::json) AS today_lessons,
       COALESCE((SELECT json_agg(json_build_object('id', g.id, 'title', g.title) ORDER BY g.title) FROM my_groups g), '[]'::json) AS groups`,
    [userId, config.tz]
  );
  const data = rows[0];
  const groupIds = data.groups.map(g => g.id);

  // Tekshirilmagan ishlar (vazifa bo'yicha)
  const pend = (await query(
    `SELECT a.id AS assignment_id, a.title, a.kind, a.status, a.group_id, g.title AS group_title,
            count(*)::int AS pending, min(s.submitted_at) AS oldest
     FROM assignment_submissions s JOIN assignments a ON a.id=s.assignment_id
     JOIN groups g ON g.id=a.group_id WHERE s.grade IS NULL AND a.group_id = ANY($1::int[])
     GROUP BY a.id, g.title ORDER BY min(s.submitted_at) LIMIT 20`, [groupIds])).rows;
  data.pending = { total: pend.reduce((n, r) => n + r.pending, 0), items: pend.slice(0, 6) };

  // Yaqin muddatlar
  data.deadlines = (await query(
    `SELECT a.id, a.title, a.kind, a.status, a.group_id, g.title AS group_title, a.due_at,
            (SELECT count(*) FROM assignment_submissions s WHERE s.assignment_id=a.id)::int AS submissions,
            (SELECT count(*) FROM group_members m WHERE m.group_id=a.group_id AND m.role='student' AND m.status='active')::int AS students
     FROM assignments a JOIN groups g ON g.id=a.group_id
     WHERE a.group_id = ANY($1::int[]) AND a.status='active' AND a.due_at > now() ORDER BY a.due_at LIMIT 5`, [groupIds])).rows;

  // E'tibor kerak talabalar (faqat o'z guruhlari)
  const risk = (await stats.atRisk()).filter(m => groupIds.includes(m.groupId));
  data.at_risk_total = risk.length;
  data.at_risk = risk.slice(0, 6);
  return data;
}

module.exports = { teacherOverview };
