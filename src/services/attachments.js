const { query } = require('../db/pool');
const { badRequest, forbidden } = require('../lib/errors');
const notify = require('../lib/notify');
const { esc } = require('../lib/format');
const groups = require('./groups');
const tasks = require('./tasks');

const TTL_MIN = 30;
const MAX_FILES = 10;

// Telegram xabaridan saqlanadigan fayl tavsifini ajratadi (yoki matn)
function extract(msg) {
  const cap = msg.caption ? String(msg.caption).slice(0, 500) : undefined;
  if (msg.photo && msg.photo.length) return { type: 'photo', file_id: msg.photo[msg.photo.length - 1].file_id, caption: cap };
  if (msg.video) return { type: 'video', file_id: msg.video.file_id, caption: cap };
  if (msg.document) return { type: 'document', file_id: msg.document.file_id, name: msg.document.file_name, caption: cap };
  if (msg.audio) return { type: 'audio', file_id: msg.audio.file_id, name: msg.audio.file_name, caption: cap };
  if (msg.voice) return { type: 'voice', file_id: msg.voice.file_id };
  if (msg.video_note) return { type: 'video_note', file_id: msg.video_note.file_id };
  if (msg.animation) return { type: 'animation', file_id: msg.animation.file_id };
  if (msg.text) return { type: 'text', text: String(msg.text).slice(0, 3000) };
  return null;
}

// Deep link: t_<vazifa> (ustoz) yoki s_<vazifa> (talaba). Rejimni yoqadi.
async function begin(user, payload) {
  const m = /^([ts])_(\d+)$/.exec(payload || '');
  if (!m) return null;
  const a = await tasks.loadAssignment(Number(m[2]));
  const kind = m[1] === 't' ? 'task' : 'sub';
  const role = await groups.roleOf(user, a.group_id);
  if (kind === 'task' && role !== 'admin' && role !== 'teacher') throw forbidden("Faqat ustoz fayl biriktira oladi");
  if (kind === 'sub' && role !== 'student') throw forbidden('Faqat guruh talabasi javob yubora oladi');
  if (kind === 'sub') {
    if (a.status !== 'active') throw badRequest('Vazifa yopilgan');
  }
  await query(
    `INSERT INTO attach_state(user_id, kind, ref_id, expires_at) VALUES ($1,$2,$3, now() + make_interval(mins => $4))
     ON CONFLICT (user_id) DO UPDATE SET kind=EXCLUDED.kind, ref_id=EXCLUDED.ref_id, expires_at=EXCLUDED.expires_at`,
    [user.id, kind, a.id, TTL_MIN]);
  return { kind, title: a.title };
}

async function active(userId) {
  return (await query(`SELECT kind, ref_id FROM attach_state WHERE user_id=$1 AND expires_at > now()`, [userId])).rows[0] || null;
}

async function finish(userId) { await query(`DELETE FROM attach_state WHERE user_id=$1`, [userId]); }

// Rejim yoqilgan foydalanuvchining shaxsiy xabari. Matn qaytaradi (javob), yoki null (rejim yo'q).
async function handleMessage(user, msg) {
  const st = await active(user.id);
  if (!st) return null;
  const item = extract(msg);
  if (!item) return "Bu turdagi xabarni qabul qila olmayman. Rasm, video, fayl, audio yoki matn yuboring.";
  const a = await tasks.loadAssignment(st.ref_id);

  // Fayl va javob matni yopiq kanalga ham saqlanadi (kim, qaysi guruh, qaysi vazifa)
  if (item.type !== 'text' || st.kind === 'sub') {
    const gTitle = (await query(`SELECT title FROM groups WHERE id=$1`, [a.group_id])).rows[0]?.title || '';
    const who = [user.first_name, user.last_name].filter(Boolean).join(' ') || 'Foydalanuvchi';
    const head = `${st.kind === 'task' ? '📎 Vazifa fayli' : '✍️ Talaba javobi'}\n` +
      `<b>${esc(a.title)}</b> · ${esc(gTitle)}\n` +
      (st.kind === 'sub' ? `👤 ${esc(who)}${user.username ? ' @' + esc(user.username) : ''}\n` : '') +
      `#vazifa${a.id} #guruh${a.group_id}${st.kind === 'sub' ? ' #talaba' + user.id : ''}`;
    const arch = await notify.archive(msg, [head, msg.caption ? esc(String(msg.caption).slice(0, 500)) : ''].filter(Boolean).join('\n\n'));
    if (arch) item.archive = arch;
  }

  if (st.kind === 'task') {
    await groups.requireRole(user, a.group_id, ['admin', 'teacher']);
    if (item.type === 'text') {
      const text = [a.description, item.text].filter(Boolean).join('\n\n').slice(0, 3000);
      await query(`UPDATE assignments SET description=$2 WHERE id=$1`, [a.id, text]);
      await query(`UPDATE attach_state SET expires_at = now() + make_interval(mins => $2) WHERE user_id=$1`, [user.id, TTL_MIN]);
      return '✅ Matn vazifa shartiga qo\'shildi.';
    }
    if (a.files.length >= MAX_FILES) return `Eng ko'pi bilan ${MAX_FILES} ta fayl biriktirish mumkin.`;
    await query(`UPDATE assignments SET files = files || $2::jsonb WHERE id=$1`, [a.id, JSON.stringify([item])]);
    // Talabalar guruhda ko'rishi uchun faylni guruhga ham yuboramiz
    const g = (await query(`SELECT tg_chat_id FROM groups WHERE id=$1`, [a.group_id])).rows[0];
    notify.sendFile(g.tg_chat_id, item, `📎 <b>${esc(a.title)}</b>`);
    await query(`UPDATE attach_state SET expires_at = now() + make_interval(mins => $2) WHERE user_id=$1`, [user.id, TTL_MIN]);
    return `✅ Fayl vazifaga biriktirildi va guruhga yuborildi (${a.files.length + 1} ta).`;
  }

  // Talaba javobi
  try {
    const r = item.type === 'text'
      ? await tasks.saveSubmission(a, user.id, { answer: item.text, appendAnswer: true })
      : await tasks.saveSubmission(a, user.id, { addFiles: [item] });
    await query(`UPDATE attach_state SET expires_at = now() + make_interval(mins => $2) WHERE user_id=$1`, [user.id, TTL_MIN]);
    return `✅ Javobingiz qabul qilindi${r.files ? ` (${r.files} ta fayl)` : ''}. Yana yuborishingiz yoki Mini App'ga qaytishingiz mumkin.`;
  } catch (e) { return e.message; }
}

module.exports = { begin, handleMessage, finish, active };
