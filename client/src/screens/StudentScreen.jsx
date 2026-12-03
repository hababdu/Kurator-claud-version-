import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useNav } from '../nav.js';
import { alertMessage, choose, confirmAction, haptic } from '../tg.js';
import { Avatar, Cell, Empty, RoleBadge, Section, Spinner, Tile, Tiles } from '../components/ui.jsx';
import { ATT_STATUS, CHARGE_STATUS, LEVEL, formatDateTime, formatDay, fullName, money, planSummary } from '../format.js';

const EVENT = { joined: "Guruhga kirdi", left: 'Guruhdan chiqdi', rejoined: 'Qaytib kirdi' };
const tone = n => (n === null ? null : n < 60 ? 'bad' : n < 80 ? 'warn' : 'ok');

export default function StudentScreen({ groupId, userId }) {
  const nav = useNav();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api('GET', `/api/admin/groups/${groupId}/students/${userId}`).then(setD).catch(e => setError(e.message)), [groupId, userId]);
  useEffect(() => { load(); }, [load]);

  if (error) return <div className="page"><Empty title="Ochib bo'lmadi">{error}</Empty></div>;
  if (!d) return <div className="page"><Spinner /></div>;
  const { member: m, metrics: x, plan, charges, lessons, events } = d;
  const name = fullName(m);

  async function changeRole() {
    const next = m.role === 'teacher' ? 'student' : 'teacher';
    const ok = await confirmAction(`${name} ${next === 'teacher' ? 'ustoz' : 'talaba'} qilinsinmi?`);
    if (!ok) return;
    try { await api('PUT', `/api/groups/${groupId}/members/${userId}/role`, { role: next }); haptic.ok(); load(); }
    catch (e) { alertMessage(e.message); }
  }

  async function chargeMenu(c) {
    const paid = !!c.paid_at;
    const pick = await choose(`${c.title} · ${money(c.amount)} so'm`, `Muddat: ${formatDay(c.due_date)}`,
      [{ id: 'toggle', text: paid ? "To'lovni bekor qilish" : "To'landi deb belgilash" }]);
    if (pick !== 'toggle') return;
    try { await api('PATCH', `/api/admin/charges/${c.id}`, { paid: !paid }); haptic.ok(); load(); }
    catch (e) { alertMessage(e.message); }
  }

  const editPlan = () => nav.push('planForm', { groupId, userId, plan, defaults: d.groupDefaults, onSaved: load });

  return (
    <div className="page">
      <div className="me">
        <Avatar name={name} id={userId} large />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="me-name">{name}</div>
          <div className="me-sub">{[m.username ? '@' + m.username : null, m.groupTitle].filter(Boolean).join(' · ')}</div>
          <div className="me-roles">
            <RoleBadge role={m.role} />
            {m.status !== 'active' && <span className="badge muted">Guruhdan chiqqan</span>}
            {!m.botStarted && <span className="badge warn">Botga yozmagan</span>}
          </div>
        </div>
      </div>

      {x && (
        <Tiles>
          <Tile value={x.attendancePct === null ? '—' : x.attendancePct + '%'} label={`Davomat · ${x.attended}/${x.lessons} dars`} tone={tone(x.attendancePct)} />
          <Tile value={LEVEL[x.activityLevel]} label={`Faollik · ${x.messages30 + x.reactions30} (30 kun)`} tone={x.activityLevel === 'none' ? 'bad' : x.activityLevel === 'low' ? 'warn' : null} />
          <Tile value={x.points} label="Ball" />
          <Tile value={x.overdueCount ? money(x.overdueSum) : '0'} label={x.overdueCount ? "Qarz (so'm)" : "Qarz yo'q"} tone={x.overdueCount ? 'bad' : 'ok'} />
        </Tiles>
      )}
      {x && x.idleDays !== null && <p className="muted-text pad">Oxirgi faollik: {x.idleDays === 0 ? 'bugun' : `${x.idleDays} kun oldin`}</p>}

      <Section header="To'lov rejasi">
        <Cell title={planSummary(plan)} chevron onClick={editPlan} />
      </Section>
      {charges.length > 0 && (
        <Section header="To'lovlar" footer="Bosib to'landi deb belgilang">
          {charges.map(c => (
            <Cell key={c.id} title={`${c.title} · ${money(c.amount)}`} subtitle={`Muddat: ${formatDay(c.due_date)}`}
              right={<span className={'badge ' + (c.status === 'paid' ? 'ok' : c.status === 'overdue' ? 'bad' : 'muted')}>{CHARGE_STATUS[c.status]}</span>}
              onClick={() => chargeMenu(c)} />
          ))}
        </Section>
      )}

      {lessons.length > 0 && (
        <Section header="Davomat (oxirgi darslar)">
          {lessons.map(l => (
            <Cell key={l.id} title={l.title} subtitle={formatDateTime(l.starts_at)}
              right={<span className={'badge ' + (l.status === 'present' ? 'ok' : l.status === 'late' ? 'warn' : 'bad')}>{ATT_STATUS[l.status || 'absent']}</span>} />
          ))}
        </Section>
      )}

      {events.length > 0 && (
        <Section header="Guruhda">
          {events.map((e, i) => <Cell key={i} title={EVENT[e.type] || e.type} subtitle={formatDateTime(e.created_at)} />)}
        </Section>
      )}

      <Section>
        <Cell title={m.role === 'teacher' ? 'Talaba qilish' : 'Ustoz qilish'} onClick={changeRole} />
      </Section>
    </div>
  );
}
