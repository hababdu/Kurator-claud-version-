import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useNav } from '../../nav.js';
import { Cell, Empty, MainAction, Section, Spinner } from '../../components/ui.jsx';
import { formatDay } from '../../format.js';

export default function ChallengeList({ isAdmin }) {
  const nav = useNav();
  const [rows, setRows] = useState(null);
  useEffect(() => { api('GET', '/api/challenges').then(setRows).catch(() => setRows([])); }, []);
  const cell = c => (
    <Cell key={c.id} title={c.title}
      subtitle={`+${c.points} ball · ${c.groups_finished}/${c.groups_total} guruh yakunlagan${c.deadline ? ' · ' + formatDay(c.deadline) + 'gacha' : ''}`}
      right={c.status === 'closed' ? <span className="badge muted">Yopiq</span> : null}
      chevron onClick={() => nav.push('challenge', { id: c.id })} />
  );
  return (
    <>
      <h1 className="title">Chellenjlar</h1>
      {!rows ? <Spinner /> : rows.length === 0
        ? <Empty title="Chellenj yo'q">{isAdmin ? "Pastdagi tugma bilan yangi chellenj e'lon qiling." : "Admin e'lon qilgach shu yerda ko'rinadi."}</Empty>
        : <>
            {rows.some(c => c.status === 'active') && <Section header="Faol">{rows.filter(c => c.status === 'active').map(cell)}</Section>}
            {rows.some(c => c.status !== 'active') && <Section header="Yakunlangan">{rows.filter(c => c.status !== 'active').map(cell)}</Section>}
          </>}
      {isAdmin && <MainAction text="Yangi chellenj" onClick={() => nav.push('challengeForm')} lifted />}
    </>
  );
}
