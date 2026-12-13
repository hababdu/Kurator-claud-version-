import { useState } from 'react';
import { api } from '../api.js';
import { useNav } from '../nav.js';
import { alertMessage, haptic } from '../tg.js';
import { Cell, Field, MainAction, Section } from '../components/ui.jsx';

// Guruhga qo'lda a'zo qo'shish (admin)
export default function MemberForm({ groupId, onSaved }) {
  const nav = useNav();
  const [who, setWho] = useState('');
  const [role, setRole] = useState('student');
  const [busy, setBusy] = useState(false);
  const v = who.trim();

  async function save() {
    setBusy(true);
    try {
      const items = v.split(/[\s,;]+/).filter(Boolean);
      const r = await api('POST', `/api/groups/${groupId}/members`, { items, role });
      haptic.ok();
      if (r.failed.length) alertMessage(`${r.added} ta qo'shildi.\nQo'shilmadi:\n` + r.failed.map(f => `${f.item}: ${f.error}`).join('\n'));
      onSaved && onSaved();
      nav.pop();
    } catch (e) { haptic.error(); alertMessage(e.message); setBusy(false); }
  }

  return (
    <div className="page has-bar">
      <h1 className="title">A'zo qo'shish</h1>
      <Section footer="Har birini yangi qatordan yoki probel bilan yozing. Telegram ID (raqam) yoki botda allaqachon bor odamning @username'i. Telegram ID ni @userinfobot orqali bilib olish mumkin.">
        <Field label="Telegram ID yoki @username (bir nechta bo'lishi mumkin)" rows={4} value={who} onChange={e => setWho(e.target.value)} autoCapitalize="none" />
      </Section>
      <Section header="Roli">
        <Cell title="Talaba" right={role === 'student' ? <span className="badge ok">✓</span> : null} onClick={() => setRole('student')} />
        <Cell title="Ustoz" right={role === 'teacher' ? <span className="badge ok">✓</span> : null} onClick={() => setRole('teacher')} />
      </Section>
      <MainAction text="Qo'shish" onClick={save} loading={busy} disabled={!v} />
    </div>
  );
}
