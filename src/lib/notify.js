// Botga to'g'ridan-to'g'ri bog'lanmaslik uchun yagona xabar yuboruvchi.
// Servislar shuni chaqiradi; bot ishga tushganda setBot() bilan ulanadi.
let bot = null;

const setBot = b => { bot = b; };

async function send(chatId, text, extra = {}) {
  if (!bot) return false;
  try {
    await bot.api.sendMessage(chatId, text, { parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...extra });
    return true;
  } catch (e) {
    console.warn('Xabar yuborilmadi:', chatId, e.description || e.message);
    return false;
  }
}

module.exports = { setBot, send };
