const config = require('../config');

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];

// "5-dekabr, 19:30" (xabarlar uchun, markaz vaqt mintaqasida)
function formatDateTime(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: config.tz, day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date(date)).map(p => [p.type, p.value])
  );
  return `${parts.day}-${MONTHS[Number(parts.month) - 1]}, ${parts.hour}:${parts.minute}`;
}

// "5-dekabr" (YYYY-MM-DD matnidan)
function formatDay(ymd) {
  const [, m, d] = String(ymd).split('-').map(Number);
  return `${d}-${MONTHS[m - 1]}`;
}

// 1200000 -> "1 200 000"
const money = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

module.exports = { formatDateTime, formatDay, money, esc };
