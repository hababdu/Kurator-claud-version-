const config = require('../config');
const { verifyInitData } = require('../lib/telegram');
const { unauthorized, forbidden } = require('../lib/errors');
const users = require('../services/users');

// req.user = bazadagi foydalanuvchi (id, tg_id, is_admin ...)
async function auth(req, res, next) {
  try {
    const raw = req.get('X-Telegram-Init-Data');
    let tgUser;
    if (config.dev && !raw) {
      tgUser = { id: Number(req.get('X-Dev-User')) || 1, first_name: 'Dev' };
      if (!req.get('X-Dev-User')) config.adminIds.add('1');
    } else {
      tgUser = verifyInitData(raw, config.botToken, config.initDataMaxAgeSec);
    }
    if (!tgUser) return next(unauthorized('Telegram orqali oching'));
    req.user = await users.upsertFromTelegram(tgUser);
    next();
  } catch (e) {
    next(e);
  }
}

const requireAdmin = (req, res, next) =>
  req.user.is_admin ? next() : next(forbidden('Faqat admin uchun'));

module.exports = { auth, requireAdmin };
