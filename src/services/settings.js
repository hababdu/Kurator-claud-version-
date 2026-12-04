const { query } = require('../db/pool');
const { badRequest } = require('../lib/errors');

const DEFAULTS = {
  remind_before: '3,1',   // to'lov muddatidan necha kun oldin eslatma (vergul bilan)
  remind_on_due: '1',     // muddat kuni eslatma
  overdue_every: '3',     // kechikkanda har necha kunda eslatma (0 = o'chiq)
  remind_hour: '9',       // eslatmalar yuboriladigan soat (markaz vaqti)
  admin_digest: '1',      // adminga kunlik hisobot
  att_min: '60',          // davomat shundan past bo'lsa "past" (%)
  inactive_days: '14',    // shuncha kun guruhda faol bo'lmasa "faol emas"
  // Ball jadvali (PDF qo'llanma tavsiyasi)
  pts_attendance: '5', pts_task: '10', pts_streak: '15', pts_help: '5', pts_creative: '5', pts_audio: '5', pts_structured: '10',
  joker_cost: '50', streak_len: '5', deadline_hours: '3'
};

const POINT_KEYS = {
  attendance: ['pts_attendance', 0, 100], task: ['pts_task', 0, 100], streak: ['pts_streak', 0, 200], help: ['pts_help', 0, 100],
  creative: ['pts_creative', 0, 100], audio: ['pts_audio', 0, 100], structured: ['pts_structured', 0, 100],
  jokerCost: ['joker_cost', 1, 1000], streakLen: ['streak_len', 2, 30], deadlineHours: ['deadline_hours', 1, 48]
};

async function get() {
  const { rows } = await query(`SELECT key, value FROM settings`);
  const raw = { ...DEFAULTS, ...Object.fromEntries(rows.map(r => [r.key, r.value])) };
  return {
    remindBefore: raw.remind_before.split(',').map(Number).filter(n => Number.isInteger(n) && n > 0),
    remindOnDue: raw.remind_on_due === '1',
    overdueEvery: Number(raw.overdue_every),
    remindHour: Number(raw.remind_hour),
    adminDigest: raw.admin_digest === '1',
    attMin: Number(raw.att_min),
    inactiveDays: Number(raw.inactive_days),
    points: Object.fromEntries(Object.entries(POINT_KEYS).map(([k, [key]]) => [k, Number(raw[key])]))
  };
}

const int = (v, min, max, name) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min || n > max) throw badRequest(`${name} noto'g'ri`);
  return n;
};

async function update(body) {
  const out = {};
  if (body.remindBefore !== undefined) {
    if (!Array.isArray(body.remindBefore)) throw badRequest("Eslatma kunlari noto'g'ri");
    const days = [...new Set(body.remindBefore.map(d => int(d, 1, 30, 'Eslatma kuni')))].sort((a, b) => b - a);
    out.remind_before = days.join(',');
  }
  if (body.remindOnDue !== undefined) out.remind_on_due = body.remindOnDue ? '1' : '0';
  if (body.overdueEvery !== undefined) out.overdue_every = String(int(body.overdueEvery, 0, 30, 'Kechikish eslatmasi'));
  if (body.remindHour !== undefined) out.remind_hour = String(int(body.remindHour, 0, 23, 'Soat'));
  if (body.adminDigest !== undefined) out.admin_digest = body.adminDigest ? '1' : '0';
  if (body.attMin !== undefined) out.att_min = String(int(body.attMin, 1, 100, 'Davomat chegarasi'));
  if (body.inactiveDays !== undefined) out.inactive_days = String(int(body.inactiveDays, 1, 90, 'Faol emaslik kunlari'));

  if (body.points && typeof body.points === 'object') {
    for (const [k, [key, min, max]] of Object.entries(POINT_KEYS)) {
      if (body.points[k] !== undefined) out[key] = String(int(body.points[k], min, max, 'Ball qiymati'));
    }
  }

  for (const [key, value] of Object.entries(out)) {
    await query(`INSERT INTO settings(key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [key, value]);
  }
  return get();
}

// Ichki: kunlik eslatma oxirgi ishga tushgan sana
const getRaw = async key => (await query(`SELECT value FROM settings WHERE key=$1`, [key])).rows[0]?.value || null;
const setRaw = (key, value) =>
  query(`INSERT INTO settings(key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value`, [key, value]);

module.exports = { get, update, getRaw, setRaw };
