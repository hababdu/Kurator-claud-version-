const { Bot, InlineKeyboard } = require('grammy');
const config = require('../config');
const users = require('../services/users');
const groups = require('../services/groups');
const notify = require('../lib/notify');
const { esc } = require('../lib/format');
const activity = require('../services/activity');
const attendance = require('../services/attendance');
const attachments = require('../services/attachments');

const ALLOWED_UPDATES = ['message', 'my_chat_member', 'chat_member', 'callback_query', 'message_reaction'];
const isGroup = chat => chat.type === 'group' || chat.type === 'supergroup';
const isOut = status => status === 'left' || status === 'kicked';

function openAppKeyboard() {
  return config.publicUrl ? new InlineKeyboard().webApp('Kurator Assistant', config.publicUrl) : undefined;
}

// Guruhga kirgan/yozgan odamni a'zo sifatida yozib qo'yadi
async function trackMember(chat, tgUser, { joined }) {
  if (!tgUser || tgUser.is_bot || !isGroup(chat)) return;
  const g = await groups.findByChat(chat.id);
  if (!g || g.status === 'archived') return;
  const u = await users.upsertFromTelegram(tgUser);
  if (joined) await groups.addMember(g.id, u.id);
  else await groups.touchMember(g.id, u.id);
}

function createBot() {
  const bot = new Bot(config.botToken);

  // Bot guruhga qo'shildi yoki chiqarildi
  bot.on('my_chat_member', async ctx => {
    const ev = ctx.myChatMember;
    if (!isGroup(ev.chat)) return;
    const now = ev.new_chat_member.status;

    if (isOut(now)) return groups.archiveChat(ev.chat.id);

    const g = await groups.registerChat(ev.chat.id, ev.chat.title);
    if (isOut(ev.old_chat_member.status) && g.status === 'pending') {
      const text = `🆕 <b>Yangi guruh ulandi:</b> ${esc(ev.chat.title || '')}\n` +
        `Mini App'da guruhni faollashtiring va ustozni tayinlang.\n\n` +
        `<i>Muhim: botni guruhda admin qiling, shunda u a'zolarning kirish-chiqishini ko'radi.</i>`;
      for (const tgId of await users.listAdminTgIds()) await notify.send(tgId, text, { reply_markup: openAppKeyboard() });
    }
  });

  // A'zolar kirdi/chiqdi (xizmat xabarlari, bot admin bo'lmasa ham keladi)
  bot.on('message:new_chat_members', async ctx => {
    for (const m of ctx.message.new_chat_members) await trackMember(ctx.chat, m, { joined: true });
  });
  bot.on('message:left_chat_member', async ctx => {
    const m = ctx.message.left_chat_member;
    if (m.is_bot || !isGroup(ctx.chat)) return;
    const g = await groups.findByChat(ctx.chat.id);
    if (!g) return;
    const u = await users.upsertFromTelegram(m);
    await groups.removeMember(g.id, u.id);
  });

  // Bot admin bo'lsa Telegram chat_member yangilanishini ham yuboradi (havola orqali kirganlar uchun)
  bot.on('chat_member', async ctx => {
    const ev = ctx.chatMember;
    if (!isGroup(ev.chat)) return;
    const wasIn = !isOut(ev.old_chat_member.status);
    const isIn = !isOut(ev.new_chat_member.status);
    const tgUser = ev.new_chat_member.user;
    if (!wasIn && isIn) return trackMember(ev.chat, tgUser, { joined: true });
    if (wasIn && !isIn && !tgUser.is_bot) {
      const g = await groups.findByChat(ev.chat.id);
      if (!g) return;
      const u = await users.upsertFromTelegram(tgUser);
      await groups.removeMember(g.id, u.id);
    }
  });

  // Oddiy guruh superguruhga aylandi: chat ID o'zgaradi
  bot.on('message:migrate_to_chat_id', async ctx => {
    const ok = await groups.migrateChat(ctx.chat.id, ctx.message.migrate_to_chat_id);
    if (ok) console.log('Guruh superguruhga ko\'chdi:', ctx.chat.id, '->', ctx.message.migrate_to_chat_id);
  });

  // «Men shu guruhdaman» tugmasi: bosgan odam guruh a'zosi sifatida yoziladi
  bot.callbackQuery(/^join:(\d+)$/, async ctx => {
    const chat = ctx.callbackQuery.message && ctx.callbackQuery.message.chat;
    if (!chat || !isGroup(chat) || ctx.from.is_bot) return ctx.answerCallbackQuery();
    const u = await users.upsertFromTelegram(ctx.from);
    const g = await groups.enrollFromChat(chat.id, u.id);
    await ctx.answerCallbackQuery({ text: g ? "✅ Siz guruh ro'yxatiga yozildingiz" : 'Bu guruh topilmadi', show_alert: false });
  });

  // Admin uchun: bazaning zaxira nusxasini hozir yopiq kanalga yuborish
  bot.command('zaxira', async ctx => {
    if (ctx.chat.type !== 'private' || !config.adminIds.has(String(ctx.from.id))) return;
    const r = await require('../services/backup').sendToChannel().catch(e => ({ ok: false, reason: e.message }));
    await ctx.reply(r.ok ? `✅ Zaxira kanalga yuborildi (${r.tables} jadval, ${r.rows} qator)` : `⚠️ ${r.reason}`);
  });

  bot.command('start', async ctx => {
    if (ctx.chat.type !== 'private') return;
    await users.upsertFromTelegram(ctx.from);
    await users.markBotStarted(ctx.from.id, true);
    const me = await users.upsertFromTelegram(ctx.from);
    if (ctx.match) {
      try {
        const r = await attachments.begin(me, ctx.match);
        if (r) {
          return ctx.reply(r.kind === 'task'
            ? `📎 <b>${esc(r.title)}</b>\nVazifa uchun rasm, video, fayl yoki matn yuboring. Tugagach Mini App'ga qayting.`
            : `✍️ <b>${esc(r.title)}</b>\nJavobingizni yuboring: rasm, video, fayl, audio yoki matn (bir nechta bo'lishi mumkin). Tugagach Mini App'ga qayting.`,
            { parse_mode: 'HTML', reply_markup: openAppKeyboard() });
        }
      } catch (e) { return ctx.reply(e.message); }
    }
    await ctx.reply(
      'Assalomu alaykum! Bu o\'quv markaz yordamchisi: guruhlar, darslar, vazifalar va natijalar shu yerda.',
      { reply_markup: openAppKeyboard() });
  });

  // "✅ Darsdaman" tugmasi
  bot.callbackQuery(/^att:(\d+)$/, async ctx => {
    let text = 'Xatolik, keyinroq urinib ko\'ring';
    try {
      text = await attendance.checkin({
        lessonId: Number(ctx.match[1]), chatId: ctx.callbackQuery.message?.chat.id, tgUser: ctx.from
      });
    } catch (e) { console.error('Davomat xatosi:', e.message); }
    await ctx.answerCallbackQuery({ text }).catch(() => {});
  });

  // Reaksiyalar faollik hisoblanadi (bot guruhda admin bo'lishi kerak)
  bot.on('message_reaction', async ctx => {
    const ev = ctx.messageReaction;
    if (!isGroup(ev.chat) || !ev.user || ev.user.is_bot) return;
    if ((ev.new_reaction || []).length <= (ev.old_reaction || []).length) return;
    const g = await groups.findByChat(ev.chat.id);
    if (!g || g.status !== 'active') return;
    const u = await users.upsertFromTelegram(ev.user);
    await groups.touchMember(g.id, u.id);
    await activity.record(g.id, u.id, { reactions: 1 });
  });

  // Guruhda yozgan odamni a'zo sifatida yozib qo'yadi va faolligini hisoblaydi; shaxsiy yozishma = /start bosgan
  bot.on('message', async (ctx, next) => {
    if (isGroup(ctx.chat) && ctx.from && !ctx.from.is_bot) {
      const g = await groups.findByChat(ctx.chat.id);
      if (g && g.status !== 'archived') {
        const u = await users.upsertFromTelegram(ctx.from);
        await groups.touchMember(g.id, u.id);
        const text = ctx.message.text || '';
        if (g.status === 'active' && !text.startsWith('/')) await activity.record(g.id, u.id, { messages: 1 });
      }
    } else if (ctx.chat.type === 'private' && ctx.from) {
      await users.markBotStarted(ctx.from.id, true);
      if (!(ctx.message.text || '').startsWith('/')) {
        const me = await users.upsertFromTelegram(ctx.from);
        const reply = await attachments.handleMessage(me, ctx.message).catch(e => e.message);
        if (reply) return ctx.reply(reply, { reply_markup: openAppKeyboard() });
      }
    }
    return next();
  });

  bot.catch(err => console.error('Bot xatosi:', err.message));
  return bot;
}

async function launch(bot, app) {
  notify.setBot(bot);
  try { await bot.init(); notify.setBotUsername(bot.botInfo.username); } catch (e) { console.warn('Bot ma\'lumoti olinmadi:', e.message); }
  if (config.publicUrl) {
    await bot.api.setWebhook(`${config.publicUrl}/telegram/webhook`, {
      secret_token: config.webhookSecret,
      allowed_updates: ALLOWED_UPDATES
    });
    await bot.api.setChatMenuButton({
      menu_button: { type: 'web_app', text: 'Ochish', web_app: { url: config.publicUrl } }
    }).catch(e => console.warn('Menu tugmasi o\'rnatilmadi:', e.message));
    console.log('Bot webhook rejimida:', config.publicUrl);
  } else {
    await bot.api.deleteWebhook();
    bot.start({ allowed_updates: ALLOWED_UPDATES });
    console.log('Bot polling rejimida (PUBLIC_URL yo\'q)');
  }
}

module.exports = { createBot, launch };
