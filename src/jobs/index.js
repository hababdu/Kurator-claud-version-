const { InlineKeyboard } = require('grammy');
const { query } = require('../db/pool');
const dates = require('../lib/dates');
const notify = require('../lib/notify');
const { formatDay, money, esc } = require('../lib/format');
const settings = require('../services/settings');
const users = require('../services/users');
const payments = require('../services/payments');

const TICK_MS = 60 * 1000;
let running = false;

/* Dars boshlanganda guruhga "Darsdaman" tugmasi bilan xabar tashlaydi */
async function runCheckins() {
  const due = (await query(
    `SELECT l.id, l.title, g.tg_chat_id
     FROM lessons l JOIN groups g ON g.id = l.group_id AND g.status = 'active'
     WHERE l.status = 'planned' AND l.checkin_sent_at IS NULL
       AND l.starts_at <= now() AND l.starts_at > now() - interval '6 hours'`)).rows;

  for (const l of due) {
    // Bir nechta ishga tushish bir xabarni ikki marta yubormasligi uchun avval "band qilamiz"
    const claim = await query(`UPDATE lessons SET checkin_sent_at = now() WHERE id=$1 AND checkin_sent_at IS NULL RETURNING id`, [l.id]);
    if (!claim.rowCount) continue;
    const msg = await notify.send(
      l.tg_chat_id,
      `📚 <b>${esc(l.title)}</b> boshlandi!\nDarsda bo'lsangiz, pastdagi tugmani bosing.`,
      { reply_markup: new InlineKeyboard().text('✅ Darsdaman', `att:${l.id}`) });
    if (msg && msg.message_id) {
      await query(`UPDATE lessons SET checkin_message_id=$2 WHERE id=$1`, [l.id, msg.message_id]);
    } else {
      await query(`UPDATE lessons SET checkin_sent_at = NULL WHERE id=$1`, [l.id]); // keyingi daqiqada qayta uriniladi
    }
  }
}

function reminderText(r, kind, diff) {
  const head = kind === 'overdue' ? "❗ <b>To'lov muddati o'tgan</b>" : "💳 <b>To'lov eslatmasi</b>";
  const when = kind === 'overdue' ? `${-diff} kun oldin` : diff === 0 ? 'bugun' : `${diff} kundan keyin`;
  return `${head}\n${esc(r.group_title)}\n${esc(r.title)}: <b>${money(r.amount)} so'm</b>\nMuddat: ${formatDay(r.due_date)} (${when})\n\nSavollar bo'lsa kuratorga yozing.`;
}

/* To'lov eslatmalari: kuniga bir marta, admin belgilagan soatdan keyin */
async function runReminders() {
  const cfg = await settings.get();
  const today = dates.today();
  if (dates.hourNow() < cfg.remindHour) return;
  if ((await settings.getRaw('reminders_last_run')) === today) return;

  const rows = (await query(
    `SELECT c.id, c.title, c.amount, c.due_date, g.title AS group_title,
            u.id AS user_id, u.tg_id, u.first_name, u.last_name
     FROM charges c
     JOIN groups g ON g.id = c.group_id AND g.status = 'active'
     JOIN users u ON u.id = c.user_id
     JOIN group_members m ON m.group_id = c.group_id AND m.user_id = c.user_id AND m.status = 'active' AND m.role = 'student'
     WHERE c.paid_at IS NULL AND c.due_date <= $1::date + 30`, [today])).rows;

  const failed = new Set();
  let sent = 0;
  for (const r of rows) {
    const diff = dates.diffDays(r.due_date, today);
    let kind = null;
    if (diff > 0 && cfg.remindBefore.includes(diff)) kind = `before:${diff}`;
    else if (diff === 0 && cfg.remindOnDue) kind = 'due';
    else if (diff < 0 && cfg.overdueEvery > 0 && (-diff) % cfg.overdueEvery === 0) kind = 'overdue';
    if (!kind) continue;

    const claim = await query(
      `INSERT INTO reminder_log(charge_id, kind, sent_on) VALUES ($1,$2,$3::date) ON CONFLICT DO NOTHING RETURNING 1`,
      [r.id, kind, today]);
    if (!claim.rowCount) continue;

    const res = await notify.send(r.tg_id, reminderText(r, kind.startsWith('before') ? 'before' : kind, diff));
    if (res && res.message_id) {
      sent++;
      await users.markBotStarted(r.tg_id, true);
    } else {
      failed.add(`${r.first_name} ${r.last_name || ''}`.trim());
      if (res && res.blocked) await users.markBotStarted(r.tg_id, false);
    }
  }

  if (cfg.adminDigest) await sendAdminDigest(today, sent, [...failed]);
  await settings.setRaw('reminders_last_run', today);
}

async function sendAdminDigest(today, sent, failed) {
  const s = await payments.summary();
  const dueToday = (await query(
    `SELECT count(*)::int AS n FROM charges c JOIN groups g ON g.id=c.group_id AND g.status='active'
     WHERE c.paid_at IS NULL AND c.due_date = $1::date`, [today])).rows[0].n;
  if (!s.overdueCount && !dueToday && !failed.length) return;

  const lines = ["📊 <b>Kunlik to'lov hisoboti</b>", `Eslatma yuborildi: ${sent} ta`];
  if (s.overdueCount) lines.push(`❗ Kechikkan: ${s.overdueCount} ta (${money(s.overdueSum)} so'm)`);
  if (dueToday) lines.push(`⏰ Bugun muddati: ${dueToday} ta`);
  if (failed.length) lines.push(`⚠️ Botga /start bosmaganlar (eslatma bormadi): ${failed.map(esc).join(', ')}`);
  for (const tgId of await users.listAdminTgIds()) await notify.send(tgId, lines.join('\n'));
}

async function tick() {
  if (running) return;
  running = true;
  try { await runCheckins(); } catch (e) { console.error('Davomat xabari xatosi:', e.message); }
  try { await runReminders(); } catch (e) { console.error('Eslatmalar xatosi:', e.message); }
  running = false;
}

function start() {
  setTimeout(tick, 10 * 1000);
  return setInterval(tick, TICK_MS);
}

module.exports = { start, tick, runCheckins, runReminders };
