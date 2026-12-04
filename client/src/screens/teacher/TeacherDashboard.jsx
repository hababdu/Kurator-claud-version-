import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useNav } from '../../nav.js';
import { Cell, Empty, Section, Spinner, Tiles, Tile } from '../../components/ui.jsx';
import { KIND_LABEL, flagLabel, formatDateTime, fullName } from '../../format.js';
import { AtRiskCell } from '../admin/Dashboard.jsx';

export default function TeacherDashboard() {
  const nav = useNav();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api('GET', '/api/teacher/overview').then(setData).catch(e => setError(e.message));
  }, []);

  if (error) return <Section><Empty title="Ustoz panelini yuklab bo'lmadi">{error}</Empty></Section>;
  if (!data) return <Section><Spinner /></Section>;

  return (
    <>
      <Section header="Ustoz paneli">
        <Tiles>
          <Tile value={data.groups_count} label="Guruhlar" />
          <Tile value={data.students_count} label="Talabalar" />
          <Tile value={data.today_lessons.length} label="Bugungi darslar" />
          <Tile value={data.pending.total} label="Tekshirilmagan ish" tone={data.pending.total ? 'warn' : 'ok'} />
        </Tiles>
      </Section>
      {data.pending.items.length > 0 && (
        <Section header="Tekshirish kerak">
          {data.pending.items.map(p => (
            <Cell key={p.assignment_id} title={p.title} subtitle={`${p.group_title} · eng eskisi ${formatDateTime(p.oldest)}`}
              right={<span className="badge warn">{p.pending}</span>} chevron
              onClick={() => nav.push('assignmentReview', { assignment: { id: p.assignment_id, title: p.title, kind: p.kind, status: p.status, description: null, files_count: 0 } })} />
          ))}
        </Section>
      )}
      {data.deadlines.length > 0 && (
        <Section header="Yaqin muddatlar">
          {data.deadlines.map(d => (
            <Cell key={d.id} title={d.title} subtitle={`${d.group_title} · ${KIND_LABEL[d.kind]} · ${formatDateTime(d.due_at)}`}
              right={<span className="badge">{d.submissions}/{d.students}</span>} chevron
              onClick={() => nav.push('assignmentReview', { assignment: { id: d.id, title: d.title, kind: d.kind, status: d.status, description: null, files_count: 0 } })} />
          ))}
        </Section>
      )}
      {data.at_risk.length > 0 && (
        <Section header={`E'tibor kerak talabalar (${data.at_risk_total})`} footer="Davomati past yoki guruhda jim talabalar. Bosib batafsil ko'ring.">
          {data.at_risk.map(m => (
            <AtRiskCell key={m.groupId + '-' + m.userId} m={m}
              onOpen={() => nav.push('student', { groupId: m.groupId, userId: m.userId, teacherView: true })} />
          ))}
        </Section>
      )}
      <Section header="Bugungi darslar">
        {data.today_lessons.length ? data.today_lessons.map(l => (
          <Cell key={l.id} title={l.title}
            subtitle={`${l.groupTitle} · ${formatDateTime(l.startsAt)} · ${l.attended}/${l.students} keldi`}
            right={<span className="badge">{l.marked}/${l.students}</span>}
            chevron onClick={() => nav.push('lessonForm', { groupId: l.groupId, lesson: {
              id: l.id, title: l.title, topic: l.topic, starts_at: l.startsAt, status: l.status
            } })} />
        )) : <Empty title="Bugun dars rejalashtirilmagan">Yangi darsni kerakli guruh ichidan qo'shishingiz mumkin.</Empty>}
      </Section>
      {data.today_lessons.some(l => l.marked < l.students) && (
        <Section header="Davomatni yakunlash">
          {data.today_lessons.filter(l => l.marked < l.students).map(l => (
            <Cell key={l.id} title={l.title} subtitle={`${l.groupTitle} · ${l.students - l.marked} ta belgi kutilmoqda`}
              chevron onClick={() => nav.push('attendance', { lessonId: l.id })} />
          ))}
        </Section>
      )}
    </>
  );
}
