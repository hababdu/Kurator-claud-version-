import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useNav } from '../nav.js';
import { Avatar, Cell, Empty, Section, Spinner } from '../components/ui.jsx';
import { ROLE_LABEL, fullName, formatDateTime } from '../format.js';

function GroupCell({ g, onOpen }) {
  const sub = g.status === 'pending'
    ? 'Faollashtirishni kutmoqda'
    : g.next_lesson ? `Keyingi dars: ${formatDateTime(g.next_lesson)}` : `${g.students} talaba`;
  return (
    <Cell
      title={g.title}
      subtitle={sub}
      left={<Avatar name={g.title} id={g.id} />}
      right={g.status === 'pending' ? <span className="badge warn">Yangi</span> : g.my_role !== 'admin' ? <span className="badge">{ROLE_LABEL[g.my_role]}</span> : null}
      chevron
      onClick={onOpen}
    />
  );
}

export default function Home() {
  const nav = useNav();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('GET', '/api/me').then(setData).catch(e => setError(e.message));
  }, []);

  if (error) return <div className="page"><Empty title="Ochib bo'lmadi">{error}</Empty></div>;
  if (!data) return <div className="page"><Spinner /></div>;

  const { user, groups } = data;
  const pending = groups.filter(g => g.status === 'pending');
  const active = groups.filter(g => g.status === 'active');
  const open = g => nav.push('group', { id: g.id });

  return (
    <div className="page">
      <h1 className="title">Salom, {user.firstName}</h1>
      <p className="lead">{user.isAdmin ? 'Admin' : 'Guruhlarim'}</p>

      {pending.length > 0 && (
        <Section header="Yangi guruhlar" footer="Bot guruhga qo'shildi. Nomini tekshirib, faollashtiring va ustozni tayinlang.">
          {pending.map(g => <GroupCell key={g.id} g={g} onOpen={() => open(g)} />)}
        </Section>
      )}

      {active.length > 0 && (
        <Section header="Guruhlar">
          {active.map(g => <GroupCell key={g.id} g={g} onOpen={() => open(g)} />)}
        </Section>
      )}

      {groups.length === 0 && (user.isAdmin
        ? <Empty title="Hali guruh yo'q">Botni Telegram guruhiga qo'shing va guruh adminiga aylantiring. Guruh shu yerda paydo bo'ladi.</Empty>
        : <Empty title="Siz hali guruhga qo'shilmagansiz">Guruhga kirganingizdan keyin u shu yerda ko'rinadi.</Empty>)}
    </div>
  );
}
