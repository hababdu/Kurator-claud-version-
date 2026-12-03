const config = require('../config');

// Sanalar 'YYYY-MM-DD' matn sifatida ishlanadi (UTC hisob), vaqt mintaqasi muammosiz.
const pad = n => String(n).padStart(2, '0');

function today(tz = config.tz) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
}

function hourNow(tz = config.tz) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
}

function parse(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt : null;
}

const fmt = dt => `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
const isValid = s => !!parse(s);

function addDays(s, n) {
  const dt = parse(s);
  dt.setUTCDate(dt.getUTCDate() + n);
  return fmt(dt);
}

function addMonths(s, n) {
  const dt = parse(s);
  const day = dt.getUTCDate();
  dt.setUTCDate(1);
  dt.setUTCMonth(dt.getUTCMonth() + n);
  const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
  dt.setUTCDate(Math.min(day, last));
  return fmt(dt);
}

// a - b kunlarda
const diffDays = (a, b) => Math.round((parse(a) - parse(b)) / 864e5);

// Oylik to'lovning birinchi muddati: bugundan keyingi (yoki bugungi) pay_day
function firstMonthlyDue(todayStr, payDay) {
  const [y, m, d] = todayStr.split('-').map(Number);
  const thisMonth = `${y}-${pad(m)}-${pad(payDay)}`;
  return d <= payDay ? thisMonth : addMonths(thisMonth, 1);
}

module.exports = { today, hourNow, isValid, addDays, addMonths, diffDays, firstMonthlyDue };
