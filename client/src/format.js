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
