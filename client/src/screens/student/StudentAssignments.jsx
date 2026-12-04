import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useNav } from '../../nav.js';
import { Cell, Empty, Section, Spinner } from '../../components/ui.jsx';
import { KIND_LABEL, formatDateTime } from '../../format.js';

function badge(a) {
  if (a.my_submitted) return a.my_grade === null ? <span className="badge">Tekshirilmoqda</span> : <span className="badge ok">{a.my_grade}/100</span>;
  const late = a.due_at && new Date(a.due_at) < new Date() && !a.my_extended;
  return <span className={'badge ' + (late ? 'bad' : 'warn')}>{late ? "Muddat o'tgan" : 'Bajarilmagan'}</span>;
}

export default function StudentAssignments({ groupId }) {
  const nav = useNav();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api('GET', `/api/groups/${groupId}/assignments`).then(setItems).catch(e => setError(e.message)), [groupId]);
  useEffect(() => { load(); }, [load]);

  if (error) return <Empty title="Vazifalar yuklanmadi">{error}</Empty>;
  if (!items) return <Spinner />;
  const open = items.filter(a => a.status === 'active');
  const closed = items.filter(a => a.status !== 'active');
  const cell = a => (
    <Cell key={a.id} title={a.title}
      subtitle={[KIND_LABEL[a.kind], a.due_at ? `Muddat: ${formatDateTime(a.due_at)}` : null].filter(Boolean).join(' · ')}
      right={badge(a)} chevron onClick={() => nav.push('studentAssignment', { assignment: a, onSaved: load })} />
  );
  if (!items.length) return <Empty title="Vazifa yo'q">Ustoz vazifa qo'shgach shu yerda ko'rinadi.</Empty>;
  return (
    <>
      {open.length > 0 && <Section header="Faol vazifalar">{open.map(cell)}</Section>}
      {closed.length > 0 && <Section header="Yopilgan">{closed.map(cell)}</Section>}
    </>
  );
}
