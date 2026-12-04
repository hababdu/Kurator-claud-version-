// Telegram WebApp bilan ishlash uchun yordamchilar. Brauzerda (Telegramsiz) ham ishlaydi.
export const tg = window.Telegram && window.Telegram.WebApp;
export const inTelegram = !!(tg && tg.initData);

export function initTelegram() {
  if (!tg) return;
  tg.ready();
  tg.expand();
  try { tg.setHeaderColor('secondary_bg_color'); } catch { /* eski versiya */ }
  try { tg.setBackgroundColor('secondary_bg_color'); } catch { /* eski versiya */ }
  try { tg.disableVerticalSwipes && tg.disableVerticalSwipes(); } catch { /* eski versiya */ }
  document.documentElement.dataset.platform = tg.platform || 'web';
  // Sana/vaqt tanlagich va skrollbar Telegram mavzusiga (yorug'/qorong'i) mos bo'lsin
  const applyScheme = () => { document.documentElement.style.colorScheme = tg.colorScheme || 'light dark'; };
  applyScheme();
  tg.onEvent('themeChanged', applyScheme);
}

export const haptic = {
  tap: () => tg?.HapticFeedback?.selectionChanged(),
  ok: () => tg?.HapticFeedback?.notificationOccurred('success'),
  error: () => tg?.HapticFeedback?.notificationOccurred('error')
};

export function alertMessage(text) {
  if (inTelegram && tg.showAlert) tg.showAlert(text);
  else window.alert(text);
}

export function confirmAction(text) {
  return new Promise(resolve => {
    if (inTelegram && tg.showConfirm) tg.showConfirm(text, ok => resolve(!!ok));
    else resolve(window.confirm(text));
  });
}

// buttons: [{id, text, type?}] (Telegram'da 3 tagacha). Tanlangan id yoki null qaytaradi.
export function choose(title, message, buttons) {
  return new Promise(resolve => {
    if (inTelegram && tg.showPopup) {
      tg.showPopup(
        { title, message, buttons: [...buttons, { id: '__cancel', type: 'cancel' }] },
        id => resolve(!id || id === '__cancel' ? null : id));
    } else {
      const first = buttons[0];
      resolve(window.confirm(`${message}\n\nOK: ${first.text}`) ? first.id : null);
    }
  });
}

// Botni ochadi (fayl yuborish uchun): t.me/<bot>?start=<payload>
export function openBotLink(botUsername, payload) {
  const url = `https://t.me/${botUsername}?start=${payload}`;
  if (inTelegram && tg.openTelegramLink) tg.openTelegramLink(url);
  else window.open(url, '_blank');
}
