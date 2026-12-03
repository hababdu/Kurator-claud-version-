import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useNav } from '../nav.js';
import { alertMessage, confirmAction, haptic } from '../tg.js';
import { Cell, Empty, Section, Spinner } from '../components/ui.jsx';
import { formatDay } from '../format.js';

export default function ChallengeScreen({ id }) {
  const nav = useNav();
  const [c, setC] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api('GET', `/api/challenges/${id}`).then(setC).catch(e => setError(e.message)), [id]);
  useEffect(() => { load(); }, [load]);

  if (error) return <div className="page"><Empty title="Ochib bo'lmadi">{error}</Empty></div>;
  if (!c) return <div className="page"><Spinner /></div>;
  const isAdmin = c.groups.some(g => g.my_role === 'admin');

  const act = async (fn, msg) => {
    if (msg && !(await confirmAction(msg))) return;
    try { await fn(); haptic.ok(); load(); } catch (e) { haptic.error(); alertMessage(e.message); }
  };

  return (
    <div className="page">
      <h1 className="title">{c.title}</h1>
      <p className="lead">
        +{c.points} ball{c.max_winners ? ` · guruhda ${c.max_winners} tagacha g'olib` : ''}
        {c.deadline ? ` · ${formatDay(c.deadline)}gacha` : ''}
        {c.status === 'closed' ? ' · Yopilgan' : ''}
      </p>
      {c.description && <Section><Cell title={c.description} /></Section>}

      {c.groups.map(g => {
        const canManage = g.my_role === 'admin' || g.my_role === 'teacher';
        const open = c.status === 'active' && g.status === 'open';
        return (
          <Section key={g.group_id} header={`${g.title}${g.status === 'finished' ? ' · yakunlangan' : ''}`}>
            {g.winners.length === 0 && <Cell title="G'olib hali belgilanmagan" />}
            {g.winners.map(w => (
              <Cell key={w.user_id} title={`🏆 ${w.name}`} subtitle={`+${w.points} ball`}
                onClick={canManage && open ? () => act(() => api('DELETE', `/api/challenges/${id}/groups/${g.group_id}/winners/${w.user_id}`), `${w.name} g'oliblikdan olib tashlansinmi? Ball ham qaytariladi.`) : undefined} />
            ))}
            {canManage && open && (
              <>
                <Cell title="G'olib belgilash" chevron
                  onClick={() => nav.push('winnerPicker', { challengeId: id, groupId: g.group_id, taken: g.winners.map(w => w.user_id), max: c.max_winners, onDone: load })} />
                <Cell title="Bu guruhda yakunlash" onClick={() => act(() => api('POST', `/api/challenges/${id}/groups/${g.group_id}/finish`), "Chellenj shu guruhda yakunlansinmi?")} />
              </>
            )}
          </Section>
        );
      })}
      {isAdmin && c.status === 'active' && (
        <Section><Cell title="Chellenjni yopish" tone="danger" onClick={() => act(() => api('POST', `/api/challenges/${id}/close`), "Chellenj hamma guruhlar uchun yopilsinmi?")} /></Section>
      )}
    </div>
  );
}
