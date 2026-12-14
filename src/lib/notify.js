// Botga to'g'ridan-to'g'ri bog'lanmaslik uchun yagona xabar yuboruvchi.
// Servislar shuni chaqiradi; bot ishga tushganda setBot() bilan ulanadi.
// Muvaffaqiyatda yuborilgan xabarni, 403 da { blocked: true }, boshqa xatoda null qaytaradi.
let bot = null;

const setBot = b => { bot = b; };

// Guruh superguruhga aylangan bo'lsa Telegram yangi chat ID'ni xatoda qaytaradi: bazani yangilaymiz
async function healMigration(chatId, e) {
  const to = e && e.parameters && e.parameters.migrate_to_chat_id;
  if (!to) return null;
  try { await require('../services/groups').migrateChat(chatId, to); } catch (err) { console.warn('Chat ID ko\'chirilmadi:', err.message); return null; }
  return to;
}

// Bazadagi har bir guruh chatini tekshiradi: superguruhga ko'chgan bo'lsa chat ID yangilanadi
async function probeChat(chatId) {
  if (!bot || chatId == null) return null;
  try { await bot.api.getChat(chatId); return null; }
  catch (e) { return healMigration(chatId, e); }
}

async function send(chatId, text, extra = {}, retried = false) {
  if (!bot || chatId == null) return false;
  try {
    return await bot.api.sendMessage(chatId, text, { parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...extra });
  } catch (e) {
    if (!retried) { const to = await healMigration(chatId, e); if (to) return send(to, text, extra, true); }
    console.warn('Xabar yuborilmadi:', chatId, e.description || e.message);
    // 403: foydalanuvchi botni bloklagan yoki /start bosmagan
    return e.error_code === 403 ? { blocked: true } : null;
  }
}

// Saqlangan faylni (Telegram file_id) istalgan chatga yuboradi
const METHOD = { photo: 'sendPhoto', video: 'sendVideo', document: 'sendDocument', audio: 'sendAudio', voice: 'sendVoice', video_note: 'sendVideoNote', animation: 'sendAnimation' };
async function sendFile(chatId, file, caption) {
  if (!bot || chatId == null) return false;
  try {
    if (file.type === 'text') return await send(chatId, caption ? `${caption}\n\n${file.text}` : file.text, { parse_mode: undefined });
    const method = METHOD[file.type];
    if (!method) return false;
    const extra = caption && file.type !== 'video_note' && file.type !== 'voice' ? { caption, parse_mode: 'HTML' } : {};
    return await bot.api[method](chatId, file.file_id, extra);
  } catch (e) {
    console.warn('Fayl yuborilmadi:', chatId, e.description || e.message);
    return null;
  }
}

// Xotiradagi faylni (Buffer) hujjat qilib yuboradi
async function sendDocument(chatId, buf, filename, caption) {
  if (!bot || chatId == null) return false;
  try {
    const { InputFile } = require('grammy');
    return await bot.api.sendDocument(chatId, new InputFile(buf, filename), caption ? { caption } : {});
  } catch (e) {
    console.warn('Hujjat yuborilmadi:', chatId, e.description || e.message);
    return e.error_code === 403 ? { blocked: true } : null;
  }
}

let botUsername = process.env.BOT_USERNAME || null;
const setBotUsername = u => { if (u) botUsername = u; };
const getBotUsername = () => botUsername;

module.exports = { setBot, probeChat, send, sendFile, sendDocument, setBotUsername, getBotUsername };
