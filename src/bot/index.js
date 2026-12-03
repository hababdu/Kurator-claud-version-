const { Bot, InlineKeyboard } = require('grammy');
const config = require('../config');
const users = require('../services/users');
const groups = require('../services/groups');
const notify = require('../lib/notify');
const { esc } = require('../lib/format');

const ALLOWED_UPDATES = ['message', 'my_chat_member', 'chat_member'];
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

  bot.command('start', async ctx => {
    if (ctx.chat.type !== 'private') return;
    await users.upsertFromTelegram(ctx.from);
    await ctx.reply(
      'Assalomu alaykum! Bu o\'quv markaz yordamchisi: guruhlar, darslar, vazifalar va natijalar shu yerda.',
      { reply_markup: openAppKeyboard() });
  });

  // Guruhda yozgan, hali ro'yxatda yo'q odamni jimgina qo'shib qo'yadi
  bot.on('message', async (ctx, next) => {
    if (isGroup(ctx.chat)) await trackMember(ctx.chat, ctx.from, { joined: false });
    return next();
  });

  bot.catch(err => console.error('Bot xatosi:', err.message));
  return bot;
}

async function launch(bot, app) {
  notify.setBot(bot);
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
