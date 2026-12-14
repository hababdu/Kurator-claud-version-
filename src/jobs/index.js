const { InlineKeyboard } = require('grammy');
const { query } = require('../db/pool');
const dates = require('../lib/dates');
const notify = require('../lib/notify');
const { formatDay, money, esc } = require('../lib/format');
const settings = require('../services/settings');
const users = require('../services/users');
const payments = require('../services/payments');
const rating = require('../services/rating');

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

// Bir xil eslatma bir kunda ikki marta yuborilmasligi uchun
const claim = async (kind, ref, day) =>
  (await query(`INSERT INTO notice_log(kind, ref, sent_on) VALUES ($1,$2,$3::date) ON CONFLICT DO NOTHING RETURNING 1`, [kind, String(ref), day])).rowCount > 0;

/* Vazifa muddatiga oz qolganda topshirmagan talabaga eslatma */
async function runDeadlineReminders() {
  const { points } = await settings.get();
  const rows = (await query(
    `SELECT a.id, a.title, a.due_at, g.title AS group_title, u.id AS user_id, u.tg_id
     FROM assignments a JOIN groups g ON g.id=a.group_id AND g.status='active'
     JOIN group_members m ON m.group_id=a.group_id AND m.role='student' AND m.status='active'
     JOIN users u ON u.id=m.user_id AND u.bot_started
     WHERE a.status='active' AND a.due_at > now() AND a.due_at <= now() + make_interval(hours => $1)
       AND NOT EXISTS (SELECT 1 FROM assignment_submissions s WHERE s.assignment_id=a.id AND s.user_id=u.id)`, [points.deadlineHours])).rows;
  const today = dates.today();
  for (const r of rows) {
    if (!(await claim('deadline', `${r.id}:${r.user_id}`, today))) continue;
    const left = Math.max(1, Math.round((new Date(r.due_at) - Date.now()) / 36e5));
    await notify.send(r.tg_id, `⏰ <b>Vazifa muddati tugayapti</b>\n${esc(r.title)} (${esc(r.group_title)})\nTaxminan ${left} soat qoldi. Hozir topshiring!`);
  }
}

/* Kuniga bir marta: ustozga tekshirilmagan ishlar, talabaga bajarilmagan vazifalar */
async function runDailyDigests() {
  const cfg = await settings.get();
  const today = dates.today();
  if (dates.hourNow() < cfg.remindHour) return;
  if ((await settings.getRaw('digest_last_run')) === today) return;
  await settings.setRaw('digest_last_run', today);

  const teachers = (await query(
    `SELECT u.id, u.tg_id, count(*)::int AS n FROM assignment_submissions s
     JOIN assignments a ON a.id=s.assignment_id JOIN groups g ON g.id=a.group_id AND g.status='active'
     JOIN group_members m ON m.group_id=a.group_id AND m.role='teacher' AND m.status='active'
     JOIN users u ON u.id=m.user_id AND u.bot_started
     WHERE s.grade IS NULL GROUP BY u.id`)).rows;
  for (const t of teachers) {
    await notify.send(t.tg_id, `📝 <b>Tekshirilmagan ishlar: ${t.n} ta</b>\nMini App → guruh → Vazifalar bo'limida baholang.`);
  }

  const students = (await query(
    `SELECT u.id, u.tg_id, json_agg(a.title ORDER BY a.due_at NULLS LAST) AS titles, count(*)::int AS n
     FROM assignments a JOIN groups g ON g.id=a.group_id AND g.status='active'
     JOIN group_members m ON m.group_id=a.group_id AND m.role='student' AND m.status='active'
     JOIN users u ON u.id=m.user_id AND u.bot_started
     WHERE a.status='active' AND (a.due_at IS NULL OR a.due_at > now())
       AND NOT EXISTS (SELECT 1 FROM assignment_submissions s WHERE s.assignment_id=a.id AND s.user_id=u.id)
     GROUP BY u.id`)).rows;
  for (const s of students) {
    const shown = s.titles.slice(0, 5).map(t => `• ${esc(t)}`).join('\n');
    await notify.send(s.tg_id, `📚 <b>Bajarilmagan vazifalar: ${s.n} ta</b>\n${shown}${s.n > 5 ? '\n…' : ''}`);
  }
}

/* Har yakshanba kechqurun guruhlarga haftalik reyting e'loni */
async function runWeeklyLeaderboard() {
  const today = dates.today();
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  if (weekday !== 0 || dates.hourNow() < 20) return;
  const gs = (await query(`SELECT id FROM groups WHERE status='active'`)).rows;
  for (const g of gs) {
    if (!(await claim('leaderboard', g.id, today))) continue;
    await rating.announce(g.id).catch(e => console.error('Reyting e\'loni xatosi:', e.message));
  }
}

/* Har kuni 03:00 dan keyin bazaning to'liq nusxasi yopiq kanalga */
async function runBackup() {
  const backup = require('../services/backup');
  if (!backup.enabled() || dates.hourNow() < 3) return;
  if (!(await claim('backup', 'daily', dates.today()))) return;
  const r = await backup.sendToChannel();
  if (!r.ok) {
    console.error('Zaxira yuborilmadi:', r.reason);
    await query(`DELETE FROM notice_log WHERE kind='backup' AND sent_on=$1::date`, [dates.today()]); // keyingi daqiqada qayta urinadi
  }
}

async function tick() {
  if (running) return;
  running = true;
  try { await runCheckins(); } catch (e) { console.error('Davomat xabari xatosi:', e.message); }
  try { await runReminders(); } catch (e) { console.error('Eslatmalar xatosi:', e.message); }
  try { await runDeadlineReminders(); } catch (e) { console.error('Muddat eslatmasi xatosi:', e.message); }
  try { await runDailyDigests(); } catch (e) { console.error('Kunlik eslatma xatosi:', e.message); }
  try { await runBackup(); } catch (e) { console.error('Zaxira xatosi:', e.message); }
  try { await runWeeklyLeaderboard(); } catch (e) { console.error('Haftalik reyting xatosi:', e.message); }
  running = false;
}

/* Superguruhga aylangan guruhlarning chat ID'sini yangilash */
async function healChats() {
  const gs = (await query(`SELECT tg_chat_id FROM groups WHERE tg_chat_id IS NOT NULL`)).rows;
  for (const g of gs) await notify.probeChat(g.tg_chat_id).catch(() => {});
}

function start() {
  setTimeout(() => healChats().catch(e => console.warn('Chat tekshiruvi xatosi:', e.message)), 20 * 1000);
  setInterval(() => healChats().catch(() => {}), 6 * 3600 * 1000);
  setTimeout(tick, 10 * 1000);
  return setInterval(tick, TICK_MS);
}

module.exports = { start, tick, healChats, runBackup, runCheckins, runReminders, runDeadlineReminders, runDailyDigests, runWeeklyLeaderboard };
