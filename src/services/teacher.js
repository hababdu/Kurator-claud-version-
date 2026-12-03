const { query } = require('../db/pool');
const config = require('../config');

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
  return rows[0];
}

module.exports = { teacherOverview };
