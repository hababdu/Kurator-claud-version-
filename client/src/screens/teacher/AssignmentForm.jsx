import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useNav } from '../../nav.js';
import { alertMessage, haptic, openBotLink } from '../../tg.js';
import { Cell, Chips, Field, MainAction, Section } from '../../components/ui.jsx';
import { KIND_LABEL, formatDateTime } from '../../format.js';

export default function AssignmentForm({ groupId, onSaved }) {
  const nav = useNav();
  const [f, setF] = useState({ title: '', description: '', dueAt: '', kind: 'written', lessonId: '' });
  const [lessons, setLessons] = useState([]);
  const [busy, setBusy] = useState(false);
  const [botUsername, setBotUsername] = useState(null);
  const set = p => setF(v => ({ ...v, ...p }));

  useEffect(() => {
    api('GET', `/api/groups/${groupId}/lessons`).then(setLessons).catch(() => {});
    api('GET', '/api/me').then(m => setBotUsername(m.botUsername)).catch(() => {});
  }, [groupId]);

  async function save(attach) {
    setBusy(true);
    try {
      const a = await api('POST', `/api/groups/${groupId}/assignments`, {
        title: f.title, description: f.description, kind: f.kind,
        lessonId: f.lessonId ? Number(f.lessonId) : null, dueAt: f.dueAt ? new Date(f.dueAt).toISOString() : null
      });
      haptic.ok(); onSaved?.(); nav.pop();
      if (attach && botUsername) openBotLink(botUsername, `t_${a.id}`);
    } catch (e) { haptic.error(); alertMessage(e.message); setBusy(false); }
  }

  return (
    <div className="page has-bar">
      <h1 className="title">Yangi vazifa</h1>
      <Section header="Turi">
        <Chips options={Object.entries(KIND_LABEL)} value={f.kind} onToggle={kind => set({ kind })} />
      </Section>
      <Section footer="Vazifa aniq bir darsga bog'lanadi: dars bo'yicha uzluksizlik (streak) shunga qarab hisoblanadi.">
        <Field label="Vazifa nomi" value={f.title} onChange={e => set({ title: e.target.value })} maxLength={120} />
        <Field label="Topshiriq sharti" rows={5} value={f.description} onChange={e => set({ description: e.target.value })} />
        <label className="field">
          <span>Qaysi darsga</span>
          <select value={f.lessonId} onChange={e => set({ lessonId: e.target.value })}>
            <option value="">Darsga bog'lanmagan</option>
            {lessons.map(l => <option key={l.id} value={l.id}>{l.title} · {formatDateTime(l.starts_at)}</option>)}
          </select>
        </label>
        <Field label="Topshirish muddati (ixtiyoriy)" type="datetime-local" value={f.dueAt} onChange={e => set({ dueAt: e.target.value })} />
      </Section>
      {botUsername && (
        <Section footer="Vazifa yaratilgach bot ochiladi: rasm, video yoki fayl yuborsangiz vazifaga biriktiriladi va guruhga tushadi.">
          <Cell title="Yaratib, fayl biriktirish" subtitle="Rasm / video / fayl / audio" chevron onClick={() => f.title.trim() && save(true)} />
        </Section>
      )}
      <MainAction text="Vazifani yaratish" onClick={() => save(false)} loading={busy} disabled={!f.title.trim()} />
    </div>
  );
}
