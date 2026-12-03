import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useNav } from '../nav.js';
import { alertMessage, haptic } from '../tg.js';
import { Avatar, Cell, MainAction, Section, Spinner, Switch } from '../components/ui.jsx';
import { fullName } from '../format.js';

export default function WinnerPicker({ challengeId, groupId, taken, max, onDone }) {
  const nav = useNav();
  const [students, setStudents] = useState(null);
  const [sel, setSel] = useState([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('GET', `/api/groups/${groupId}`).then(g => setStudents(g.members.filter(m => m.role === 'student' && !taken.includes(m.user_id))));
  }, [groupId, taken]);

  const left = max ? max - taken.length : null;
  const toggle = id => { haptic.tap(); setSel(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id])); };

  async function save() {
    setBusy(true);
    try {
      await api('POST', `/api/challenges/${challengeId}/groups/${groupId}/winners`, { userIds: sel });
      haptic.ok(); onDone && onDone(); nav.pop();
    } catch (e) { haptic.error(); alertMessage(e.message); setBusy(false); }
  }

  if (!students) return <div className="page"><Spinner /></div>;
  return (
    <div className="page has-bar">
      <h1 className="title">G'oliblarni tanlang</h1>
      {left !== null && <p className="lead">Yana {left} tagacha g'olib belgilash mumkin</p>}
      <Section>
        {students.length === 0 && <Cell title="Tanlash uchun talaba yo'q" />}
        {students.map(m => (
          <Cell key={m.user_id} title={fullName(m)} left={<Avatar name={fullName(m)} id={m.user_id} small />}
            right={<Switch on={sel.includes(m.user_id)} />} onClick={() => toggle(m.user_id)} />
        ))}
      </Section>
      <MainAction text={`Ball berish${sel.length ? ` (${sel.length})` : ''}`} onClick={save} loading={busy} disabled={!sel.length || (left !== null && sel.length > left)} />
    </div>
  );
}
