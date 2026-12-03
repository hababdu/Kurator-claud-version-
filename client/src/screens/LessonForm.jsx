import { useState } from 'react';
import { api } from '../api.js';
import { useNav } from '../nav.js';
import { alertMessage, confirmAction, haptic } from '../tg.js';
import { Cell, Field, MainAction, Section, Segmented } from '../components/ui.jsx';
import { toInputValue } from '../format.js';

export default function LessonForm({ groupId, lesson }) {
  const nav = useNav();
  const editing = !!lesson;
  const [title, setTitle] = useState(lesson?.title || '');
  const [topic, setTopic] = useState(lesson?.topic || '');
  const [startsAt, setStartsAt] = useState(toInputValue(lesson?.starts_at));
  const [status, setStatus] = useState(lesson?.status || 'planned');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      const body = { title, topic, startsAt: new Date(startsAt).toISOString() };
      if (editing) await api('PATCH', `/api/lessons/${lesson.id}`, { ...body, status });
      else await api('POST', `/api/groups/${groupId}/lessons`, body);
      haptic.ok();
      nav.pop();
    } catch (e) {
      haptic.error();
      alertMessage(e.message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!(await confirmAction("Dars o'chirilsinmi?"))) return;
    try {
      await api('DELETE', `/api/lessons/${lesson.id}`);
      haptic.ok();
      nav.pop();
    } catch (e) { alertMessage(e.message); }
  }

  return (
    <div className="page has-bar">
      <h1 className="title">{editing ? 'Darsni tahrirlash' : 'Yangi dars'}</h1>

      <Section footer={editing ? null : "Dars qo'shilganda guruhga xabar boradi."}>
        <Field label="Nomi" value={title} onChange={e => setTitle(e.target.value)} placeholder="Masalan: 5-dars" maxLength={100} />
        <Field label="Mavzu (ixtiyoriy)" value={topic} onChange={e => setTopic(e.target.value)} placeholder="Dars mavzusi" maxLength={300} />
        <Field label="Boshlanish vaqti" type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.target.value)} />
      </Section>

      {editing && (
        <>
          <Section><Cell title="Davomat" subtitle="Kim darsga kelganini ko'rish va belgilash" chevron onClick={() => nav.push('attendance', { lessonId: lesson.id })} /></Section>
          <Segmented value={status} onChange={setStatus}
            options={[['planned', 'Rejada'], ['done', "O'tkazildi"], ['cancelled', 'Bekor']]} />
          <Section>
            <Cell title="Darsni o'chirish" tone="danger" onClick={remove} />
          </Section>
        </>
      )}

      <MainAction text="Saqlash" onClick={save} loading={busy} disabled={!title.trim() || !startsAt} />
    </div>
  );
}
