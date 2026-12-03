import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { alertMessage, choose, haptic } from '../tg.js';
import { Avatar, Cell, Empty, Section, Spinner } from '../components/ui.jsx';
import { ATT_STATUS, formatDateTime, fullName } from '../format.js';

export default function Attendance({ lessonId }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api('GET', `/api/lessons/${lessonId}/attendance`).then(setD).catch(e => setError(e.message)), [lessonId]);
  useEffect(() => { load(); }, [load]);

  if (error) return <div className="page"><Empty title="Ochib bo'lmadi">{error}</Empty></div>;
  if (!d) return <div className="page"><Spinner /></div>;
  const { lesson, students } = d;
  const here = students.filter(s => s.status === 'present' || s.status === 'late').length;

  async function pick(s) {
    const id = await choose(fullName(s), 'Davomatni belgilang', [
      { id: 'present', text: 'Keldi' }, { id: 'late', text: 'Kechikdi' }, { id: 'absent', text: 'Kelmadi' }
    ]);
    if (!id) return;
    try { await api('PUT', `/api/lessons/${lessonId}/attendance/${s.user_id}`, { status: id }); haptic.ok(); load(); }
    catch (e) { alertMessage(e.message); }
  }

  return (
    <div className="page">
      <h1 className="title">Davomat</h1>
      <p className="lead">{lesson.title} · {formatDateTime(lesson.starts_at)} · {here}/{students.length} keldi</p>
      {!lesson.checkin_sent_at && <Section><Cell title="Guruhga hali «Darsdaman» tugmasi yuborilmagan" subtitle="Dars boshlanganda bot o'zi yuboradi. Qo'lda ham belgilashingiz mumkin." /></Section>}
      <Section footer="Talabani bosib holatini o'zgartiring.">
        {students.length === 0 && <Cell title="Talabalar yo'q" />}
        {students.map(s => (
          <Cell key={s.user_id} title={fullName(s)} left={<Avatar name={fullName(s)} id={s.user_id} small />}
            right={<span className={'badge ' + (s.status === 'present' ? 'ok' : s.status === 'late' ? 'warn' : s.status === 'absent' ? 'bad' : 'muted')}>{s.status ? ATT_STATUS[s.status] : '—'}</span>}
            onClick={() => pick(s)} />
        ))}
      </Section>
    </div>
  );
}
