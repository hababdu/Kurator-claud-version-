import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useNav } from '../../nav.js';
import { Cell, Empty, Section, Spinner, Tiles, Tile } from '../../components/ui.jsx';
import { formatDateTime } from '../../format.js';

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
        </Tiles>
      </Section>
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
