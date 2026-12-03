const { query, withTransaction } = require('../db/pool');
const { badRequest, notFound } = require('../lib/errors');
const dates = require('../lib/dates');

const MAX_AMOUNT = 1_000_000_000;

function amountOf(v, label = 'Summa') {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0 || n > MAX_AMOUNT) throw badRequest(`${label} noto'g'ri`);
  return n;
}

// Faol talaba ekanini tekshiradi
async function requireStudent(c, groupId, userId) {
  const r = await c.query(
    `SELECT 1 FROM group_members m JOIN groups g ON g.id=m.group_id
     WHERE m.group_id=$1 AND m.user_id=$2 AND m.status='active' AND m.role='student' AND g.status='active'`,
    [groupId, userId]);
  if (!r.rowCount) throw notFound('Faol talaba topilmadi');
}

/* Rejani yaratadi (eskisini va uning to'lanmagan qarzlarini almashtiradi). To'langanlari saqlanadi. */
async function createPlanTx(c, groupId, userId, body) {
  const kind = body.kind;
  let amount, payDay = null, items = [];

  if (kind === 'monthly') {
    amount = amountOf(body.amount, 'Oylik summa');
    payDay = Number(body.payDay);
    if (!Number.isInteger(payDay) || payDay < 1 || payDay > 28) throw badRequest("To'lov kuni 1 dan 28 gacha bo'lishi kerak");
    const first = body.firstDue ? body.firstDue : dates.firstMonthlyDue(dates.today(), payDay);
    if (!dates.isValid(first)) throw badRequest("Birinchi to'lov sanasi noto'g'ri");
    items = [{ title: "Oylik to'lov", amount, due: first }];
  } else if (kind === 'installments') {
    const list = body.items;
    if (!Array.isArray(list) || list.length < 1 || list.length > 24) throw badRequest("To'lov qismlari 1 dan 24 gacha bo'lishi kerak");
    items = list.map((it, i) => {
      if (!dates.isValid(it.date)) throw badRequest(`${i + 1}-qism sanasi noto'g'ri`);
      return {
        title: list.length === 1 ? "Kurs to'lovi" : `${i + 1}-qism`,
        amount: amountOf(it.amount, `${i + 1}-qism summasi`),
        due: it.date
      };
    }).sort((a, b) => (a.due < b.due ? -1 : 1));
    amount = items.reduce((s, it) => s + it.amount, 0);
  } else {
    throw badRequest("To'lov turi noto'g'ri");
  }

  await c.query(
    `DELETE FROM charges WHERE paid_at IS NULL AND plan_id IN (SELECT id FROM payment_plans WHERE group_id=$1 AND user_id=$2)`,
    [groupId, userId]);
  await c.query(`DELETE FROM payment_plans WHERE group_id=$1 AND user_id=$2`, [groupId, userId]);
  const plan = (await c.query(
    `INSERT INTO payment_plans(group_id, user_id, kind, amount, pay_day) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [groupId, userId, kind, amount, payDay])).rows[0];
  for (const it of items) {
    await c.query(
      `INSERT INTO charges(group_id, user_id, plan_id, title, amount, due_date) VALUES ($1,$2,$3,$4,$5,$6)`,
      [groupId, userId, plan.id, it.title, it.amount, it.due]);
  }
  return plan.id;
}

const setPlan = (groupId, userId, body) => withTransaction(async c => {
  await requireStudent(c, groupId, userId);
  return createPlanTx(c, groupId, userId, body);
});

async function removePlan(groupId, userId) {
  return withTransaction(async c => {
    await c.query(
      `DELETE FROM charges WHERE paid_at IS NULL AND plan_id IN (SELECT id FROM payment_plans WHERE group_id=$1 AND user_id=$2)`,
      [groupId, userId]);
    const r = await c.query(`DELETE FROM payment_plans WHERE group_id=$1 AND user_id=$2`, [groupId, userId]);
    if (!r.rowCount) throw notFound("To'lov rejasi topilmadi");
  });
}

/* "Guruh uchun bir xil oylik": rejasi yo'q hamma faol talabaga qo'llaydi (overwrite bo'lsa hammasiga). */
async function applyGroupMonthly(groupId, { amount, payDay, overwrite }) {
  const a = amountOf(amount, 'Oylik summa');
  const d = Number(payDay);
  if (!Number.isInteger(d) || d < 1 || d > 28) throw badRequest("To'lov kuni 1 dan 28 gacha bo'lishi kerak");

  return withTransaction(async c => {
    const g = await c.query(`SELECT status FROM groups WHERE id=$1`, [groupId]);
    if (!g.rowCount || g.rows[0].status !== 'active') throw notFound('Faol guruh topilmadi');
    await c.query(`UPDATE groups SET default_amount=$2, default_pay_day=$3 WHERE id=$1`, [groupId, a, d]);

    const students = (await c.query(
      `SELECT m.user_id FROM group_members m
       WHERE m.group_id=$1 AND m.status='active' AND m.role='student'
         AND ($2::boolean OR NOT EXISTS (SELECT 1 FROM payment_plans p WHERE p.group_id=m.group_id AND p.user_id=m.user_id))`,
      [groupId, !!overwrite])).rows;
    for (const s of students) await createPlanTx(c, groupId, s.user_id, { kind: 'monthly', amount: a, payDay: d });
    return { applied: students.length };
  });
}

/* To'landi / bekor qilish. Oylik rejada to'langanda keyingi oy qarzi o'zi paydo bo'ladi. */
async function setPaid(chargeId, paid, note) {
  return withTransaction(async c => {
    const r = await c.query(
      `SELECT c.id, c.group_id, c.user_id, c.plan_id, c.title, c.amount, c.due_date, p.kind
       FROM charges c LEFT JOIN payment_plans p ON p.id=c.plan_id WHERE c.id=$1 FOR UPDATE OF c`, [chargeId]);
    if (!r.rowCount) throw notFound("To'lov topilmadi");
    const ch = r.rows[0];
    await c.query(
      `UPDATE charges SET paid_at = CASE WHEN $2::boolean THEN now() ELSE NULL END, note = $3 WHERE id=$1`,
      [chargeId, !!paid, note === undefined ? null : String(note || '').slice(0, 200) || null]);

    if (paid && ch.kind === 'monthly') {
      const next = dates.addMonths(ch.due_date, 1);
      await c.query(
        `INSERT INTO charges(group_id, user_id, plan_id, title, amount, due_date)
         SELECT $1,$2,$3,$4,$5,$6
         WHERE NOT EXISTS (SELECT 1 FROM charges WHERE plan_id=$3 AND due_date=$6)`,
        [ch.group_id, ch.user_id, ch.plan_id, ch.title, ch.amount, next]);
    }
  });
}

const CHARGE_COLS = `
  c.id, c.group_id, g.title AS group_title, c.user_id,
  u.first_name, u.last_name, u.username, u.bot_started,
  c.title, c.amount, c.due_date, c.paid_at, c.note,
  CASE WHEN c.paid_at IS NOT NULL THEN 'paid' WHEN c.due_date < $1::date THEN 'overdue' ELSE 'upcoming' END AS status`;

async function listCharges({ status, groupId, userId }) {
  const today = dates.today();
  const where = [`g.status='active'`, `($2::int IS NULL OR c.group_id=$2)`, `($3::int IS NULL OR c.user_id=$3)`];
  let order = 'c.due_date, c.id', limit = 300;
  if (status === 'overdue') where.push(`c.paid_at IS NULL AND c.due_date < $1::date`);
  else if (status === 'upcoming') where.push(`c.paid_at IS NULL AND c.due_date >= $1::date`);
  else if (status === 'paid') { where.push(`c.paid_at IS NOT NULL`); order = 'c.paid_at DESC'; limit = 100; }
  const { rows } = await query(
    `SELECT ${CHARGE_COLS} FROM charges c
     JOIN groups g ON g.id=c.group_id JOIN users u ON u.id=c.user_id
     WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ${limit}`,
    [today, groupId || null, userId || null]);
  return rows;
}

// Dashboard uchun yig'ma raqamlar
async function summary() {
  const today = dates.today();
  const { rows } = await query(
    `SELECT
       count(*) FILTER (WHERE c.paid_at IS NULL AND c.due_date < $1::date)::int AS overdue_count,
       COALESCE(sum(c.amount) FILTER (WHERE c.paid_at IS NULL AND c.due_date < $1::date), 0)::bigint AS overdue_sum,
       count(*) FILTER (WHERE c.paid_at IS NULL AND c.due_date BETWEEN $1::date AND $1::date + 7)::int AS soon_count,
       COALESCE(sum(c.amount) FILTER (WHERE c.paid_at IS NULL AND c.due_date BETWEEN $1::date AND $1::date + 7), 0)::bigint AS soon_sum,
       COALESCE(sum(c.amount) FILTER (WHERE c.paid_at IS NOT NULL AND date_trunc('month', c.paid_at AT TIME ZONE $2) = date_trunc('month', now() AT TIME ZONE $2)), 0)::bigint AS paid_month_sum
     FROM charges c JOIN groups g ON g.id=c.group_id AND g.status='active'`,
    [today, require('../config').tz]);
  const noPlan = await query(
    `SELECT count(*)::int AS n FROM group_members m JOIN groups g ON g.id=m.group_id AND g.status='active'
     WHERE m.status='active' AND m.role='student'
       AND NOT EXISTS (SELECT 1 FROM payment_plans p WHERE p.group_id=m.group_id AND p.user_id=m.user_id)`);
  const r = rows[0];
  return {
    overdueCount: r.overdue_count, overdueSum: Number(r.overdue_sum),
    soonCount: r.soon_count, soonSum: Number(r.soon_sum),
    paidMonthSum: Number(r.paid_month_sum), noPlanCount: noPlan.rows[0].n
  };
}

module.exports = { setPlan, removePlan, applyGroupMonthly, setPaid, listCharges, summary };
