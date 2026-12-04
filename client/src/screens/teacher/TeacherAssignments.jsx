import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useNav } from '../../nav.js';
import { Cell, Empty, MainAction, Section, Spinner } from '../../components/ui.jsx';
import { KIND_LABEL, formatDateTime } from '../../format.js';

export default function TeacherAssignments({ groupId, canManage }) {
  const nav = useNav();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api('GET', `/api/groups/${groupId}/assignments`).then(setItems).catch(e => setError(e.message)), [groupId]);
  useEffect(() => { load(); }, [load]);
  if (error) return <Empty title="Vazifalar ochilmadi">{error}</Empty>;
  if (!items) return <Spinner />;
  return (
    <>
      <Section header="Vazifalar" footer="Bosib topshirilgan ishlarni tekshiring va baholang.">
        {items.length ? items.map(a => {
          const pending = a.submissions - a.graded;
          return (
            <Cell key={a.id} title={a.title}
              subtitle={[KIND_LABEL[a.kind], a.lesson_title, `${a.submissions}/${a.students} topshirgan`, a.due_at ? `Muddat: ${formatDateTime(a.due_at)}` : null].filter(Boolean).join(' · ')}
              right={pending > 0 ? <span className="badge warn">{pending} tekshirilmagan</span> : a.status === 'closed' ? <span className="badge muted">Yopiq</span> : null}
              chevron onClick={() => nav.push('assignmentReview', { assignment: a, onSaved: load })} />
          );
        }) : <Empty title="Hali vazifa yo'q">Guruh uchun birinchi topshiriqni yarating.</Empty>}
      </Section>
      {canManage && <MainAction text="Vazifa yaratish" onClick={() => nav.push('assignmentForm', { groupId, onSaved: load })} />}
    </>
  );
}
