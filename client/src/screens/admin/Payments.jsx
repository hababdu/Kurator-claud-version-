import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { prefetch, useGet } from '../../hooks.js';
import { useNav } from '../../nav.js';
import { alertMessage, choose, haptic } from '../../tg.js';
import { Avatar, Cell, Empty, Section, Segmented, SwipeTabs, Spinner } from '../../components/ui.jsx';
import { formatDay, fullName, money } from '../../format.js';

export default function Payments() {
  const nav = useNav();
  const [status, setStatus] = useState('overdue');
  const { data: rows, reload: load } = useGet(`/api/admin/charges?status=${status}`);
  useEffect(() => { ['overdue', 'upcoming', 'paid'].forEach(k => k !== status && prefetch(`/api/admin/charges?status=${k}`)); }, [rows]); // eslint-disable-line react-hooks/exhaustive-deps

  async function open(c) {
    const paid = !!c.paid_at;
    const pick = await choose(`${fullName(c)} · ${money(c.amount)} so'm`, `${c.group_title} · ${c.title} · ${formatDay(c.due_date)}`, [
      { id: 'toggle', text: paid ? "To'lovni bekor qilish" : "To'landi deb belgilash" },
      { id: 'student', text: "Talaba sahifasi" }
    ]);
    if (pick === 'student') return nav.push('student', { groupId: c.group_id, userId: c.user_id });
    if (pick === 'toggle') {
      try { await api('PATCH', `/api/admin/charges/${c.id}`, { paid: !paid }); haptic.ok(); load(); }
      catch (e) { haptic.error(); alertMessage(e.message); }
    }
  }

  const total = rows ? rows.reduce((s, c) => s + Number(c.amount), 0) : 0;
  return (
    <SwipeTabs ids={['overdue', 'upcoming', 'paid']} value={status} onChange={setStatus} header={<>
      <h1 className="title">To'lovlar</h1>
      <Segmented value={status} onChange={s => { haptic.tap(); setStatus(s); }}
        options={[['overdue', 'Kechikkan'], ['upcoming', 'Yaqin'], ['paid', "To'langan"]]} />
    </>}>
      {!rows ? <Spinner /> : rows.length === 0
        ? <Empty title="Bo'sh">{status === 'overdue' ? "Kechikkan to'lov yo'q 👍" : "Bu bo'limda to'lov yo'q"}</Empty>
        : (
          <Section footer={status !== 'paid' ? `Jami: ${money(total)} so'm · bosib «to'landi» deb belgilang` : null}>
            {rows.map(c => (
              <Cell key={c.id} title={fullName(c)}
                subtitle={`${c.group_title} · ${c.title} · ${formatDay(c.paid_at ? c.paid_at.slice(0, 10) : c.due_date)}`}
                left={<Avatar name={fullName(c)} id={c.user_id} small />}
                right={<b>{money(c.amount)}</b>} onClick={() => open(c)} />
            ))}
          </Section>
        )}
    </SwipeTabs>
  );
}
