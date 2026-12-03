const { query } = require('../db/pool');
const dates = require('../lib/dates');

// Guruhdagi faollikni kunlik hisoblagichga qo'shadi
async function record(groupId, userId, { messages = 0, reactions = 0 }) {
  await query(
    `INSERT INTO member_activity(group_id, user_id, day, messages, reactions) VALUES ($1,$2,$3::date,$4,$5)
     ON CONFLICT (group_id, user_id, day) DO UPDATE SET
       messages = member_activity.messages + EXCLUDED.messages,
       reactions = member_activity.reactions + EXCLUDED.reactions`,
    [groupId, userId, dates.today(), messages, reactions]);
}

module.exports = { record };
