import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { prefetch, useGet } from '../hooks.js';
import { alertMessage, choose, confirmAction, haptic } from '../tg.js';
import { Avatar, Cell, Empty, Section, Segmented, SwipeTabs, Spinner } from '../components/ui.jsx';
import { fullName } from '../format.js';

const medal = r => (r === 1 ? '🥇' : r === 2 ? '🥈' : r === 3 ? '🥉' : r);

export default function Leaderboard({ groupId, canManage }) {
  const [period, setPeriod] = useState('all');
  const { data, reload: load } = useGet(`/api/groups/${groupId}/leaderboard?period=${period}`);
  useEffect(() => { prefetch(`/api/groups/${groupId}/leaderboard?period=${period === 'all' ? 'week' : 'all'}`); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  async function bonus(r) {
    const pick = await choose(fullName(r), "Qo'shimcha ball berish", [
      { id: 'help', text: "O'zaro yordam +5" }, { id: 'creative', text: 'Kreativ konspekt +5' }, { id: 'structured', text: 'Tizimli konspekt +10' }
    ]);
    if (!pick) return;
    try { await api('POST', `/api/groups/${groupId}/points`, { userId: r.user_id, category: pick }); haptic.ok(); load(); }
    catch (e) { haptic.error(); alertMessage(e.message); }
  }

  async function announce() {
    if (!(await confirmAction("Reyting guruhga e'lon qilinsinmi?"))) return;
    try { await api('POST', `/api/groups/${groupId}/leaderboard/announce`); haptic.ok(); alertMessage("Guruhga yuborildi"); }
    catch (e) { alertMessage(e.message); }
  }

  return (
    <SwipeTabs ids={['all', 'week']} value={period} onChange={setPeriod}
      header={<Segmented value={period} onChange={p => { haptic.tap(); setPeriod(p); }} options={[['all', 'Umumiy'], ['week', 'Shu hafta']]} />}>
      {!data ? <Spinner /> : data.rows.length === 0 ? <Empty title="Talabalar yo'q">Guruhga talabalar qo'shilgach reyting shu yerda ko'rinadi.</Empty> : (
        <Section footer={canManage ? "Talabani bosib qo'shimcha ball bering." : null}>
          {data.rows.map(r => (
            <Cell key={r.user_id} title={fullName(r) + (r.user_id === data.myUserId ? ' (siz)' : '')}
              left={<div className="rank">{medal(r.rank)}</div>}
              right={<b>{r.points}</b>}
              onClick={canManage ? () => bonus(r) : undefined} />
          ))}
        </Section>
      )}
      {canManage && <Section><Cell title="Reytingni guruhga e'lon qilish" onClick={announce} /></Section>}
    </SwipeTabs>
  );
}
