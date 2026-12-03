import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useNav } from '../../nav.js';
import { Empty, Section, Spinner } from '../../components/ui.jsx';
import { AtRiskCell } from './Dashboard.jsx';

export default function Stats() {
  const nav = useNav();
  const [rows, setRows] = useState(null);
  useEffect(() => { api('GET', '/api/admin/at-risk').then(setRows).catch(() => setRows([])); }, []);
  return (
    <>
      <h1 className="title">Statistika</h1>
      <p className="lead">Davomati past, guruhda jim yoki to'lovi kechikkan talabalar</p>
      {!rows ? <Spinner /> : rows.length === 0
        ? <Empty title="Hammasi joyida">Hozircha e'tibor talab qiladigan talaba yo'q.</Empty>
        : <Section footer="Chegaralarni «Sozlamalar»dan o'zgartirasiz.">
            {rows.map(m => <AtRiskCell key={m.groupId + '-' + m.userId} m={m} onOpen={() => nav.push('student', { groupId: m.groupId, userId: m.userId })} />)}
          </Section>}
    </>
  );
}
