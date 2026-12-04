const MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
const pad = n => String(n).padStart(2, '0');

export function formatDateTime(iso) {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// <input type="datetime-local"> uchun qiymat (qurilma vaqtida)
export function toInputValue(iso) {
  const d = iso ? new Date(iso) : new Date(Date.now() + 3600e3);
  d.setMinutes(0, 0, 0);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const fullName = m => [m.first_name || m.firstName, m.last_name || m.lastName].filter(Boolean).join(' ') || 'Nomsiz';

export const ROLE_LABEL = { admin: 'Admin', teacher: 'Ustoz', student: 'Talaba' };
export const LESSON_STATUS = { planned: 'Rejada', done: "O'tkazildi", cancelled: 'Bekor qilindi' };

export function plural(n, one) { return `${n} ${one}`; }

export const money = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

// 'YYYY-MM-DD' -> "5 dek"
export function formatDay(ymd) {
  const [, m, d] = String(ymd).split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

export const LEVEL = { none: 'Passiv', low: 'Past', medium: "O'rta", high: 'Yuqori' };
export const ATT_STATUS = { present: 'Keldi', late: 'Kechikdi', absent: 'Kelmadi' };
export const CHARGE_STATUS = { paid: "To'langan", overdue: 'Kechikkan', upcoming: 'Kutilmoqda' };

export function flagLabel(f, m) {
  if (f === 'attendance') return `Davomat ${m.attendancePct}%`;
  if (f === 'inactive') return m.idleDays === null ? 'Faol emas' : `${m.idleDays} kun jim`;
  if (f === 'overdue') return `Qarz ${money(m.overdueSum)}`;
  return f;
}

export const planSummary = p => !p ? "Reja yo'q"
  : p.kind === 'monthly' ? `Oylik ${money(p.amount)} so'm · har oy ${p.pay_day}-kuni`
  : `Bo'lib to'lash · jami ${money(p.amount)} so'm`;

export const todayYmd = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
export const addDaysYmd = (ymd, n) => {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y, m - 1, d + n);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};

export const KIND_LABEL = { written: 'Yozma mashq', audio: 'Ovozli vazifa', test: 'Test / QuizBot', reading: 'Mutolaa / tahlil' };
export const REASON_LABEL = {
  attendance: 'Darsga o‘z vaqtida kirdi', task: 'Vazifa', challenge: 'Chellenj g‘olibligi', streak: 'Uzluksizlik (streak)',
  help: 'O‘zaro yordam', creative: 'Kreativ konspekt', structured: 'Tizimli konspekt', audio: 'Ovozli faollik',
  manual: 'Qo‘shimcha ball', joker: 'Joker'
};
export const signed = n => (n > 0 ? '+' : '') + n;
