// Botga to'g'ridan-to'g'ri bog'lanmaslik uchun yagona xabar yuboruvchi.
// Servislar shuni chaqiradi; bot ishga tushganda setBot() bilan ulanadi.
// Muvaffaqiyatda yuborilgan xabarni, 403 da { blocked: true }, boshqa xatoda null qaytaradi.
let bot = null;

const setBot = b => { bot = b; };

async function send(chatId, text, extra = {}) {
  if (!bot) return false;
  try {
    return await bot.api.sendMessage(chatId, text, { parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...extra });
  } catch (e) {
    console.warn('Xabar yuborilmadi:', chatId, e.description || e.message);
    // 403: foydalanuvchi botni bloklagan yoki /start bosmagan
    return e.error_code === 403 ? { blocked: true } : null;
  }
}

module.exports = { setBot, send };
