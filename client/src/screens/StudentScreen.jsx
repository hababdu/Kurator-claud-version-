import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { useNav } from '../nav.js';
import { alertMessage, choose, confirmAction, haptic } from '../tg.js';
import { Avatar, Cell, Empty, RoleBadge, Section, Spinner, Tile, Tiles } from '../components/ui.jsx';
import { ATT_STATUS, CHARGE_STATUS, LEVEL, formatDateTime, formatDay, fullName, money, planSummary } from '../format.js';

const EVENT = { join: 'Guruhga kirdi', leave: 'Guruhdan chiqdi' };
const tone = n => (n === null ? null : n < 60 ? 'bad' : n < 80 ? 'warn' : 'ok');

export default function StudentScreen({ groupId, userId, teacherView = false }) {
  const nav = useNav();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => api('GET', teacherView ? `/api/teacher/groups/${groupId}/students/${userId}` : `/api/admin/groups/${groupId}/students/${userId}`).then(setD).catch(e => setError(e.message)), [groupId, userId, teacherView]);
  useEffect(() => { load(); }, [load]);

  if (error) return <div className="page"><Empty title="Ochib bo'lmadi">{error}</Empty></div>;
  if (!d) return <div className="page"><Spinner /></div>;
  const { member: m, metrics: x, plan, charges = [], lessons, events, history = [], tasks = [] } = d;
  const name = fullName(m);

  async function removeFromGroup() {
    if (!(await confirmAction("Talaba guruhdan chiqarilsinmi? Ballari va to'lov tarixi saqlanadi."))) return;
    try { await api('DELETE', `/api/groups/${groupId}/members/${userId}`); haptic.ok(); nav.pop(); }
    catch (e) { alertMessage(e.message); }
  }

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
        </Tiles>
      )}
      {x && x.idleDays !== null && <p className="muted-text pad">Oxirgi faollik: {x.idleDays === 0 ? 'bugun' : `${x.idleDays} kun oldin`}</p>}

      {tasks.length > 0 && (
        <Section header="Vazifalar">
          {tasks.map(t => (
            <Cell key={t.id} title={t.title}
              subtitle={t.submitted_at ? formatDateTime(t.submitted_at) + (t.on_time ? '' : ' · kechikkan') : 'Topshirmagan'}
              right={<span className={'badge ' + (t.grade !== null ? 'ok' : t.submitted_at ? 'warn' : 'bad')}>{t.grade !== null ? t.grade + '/100' : t.submitted_at ? 'Tekshirilmagan' : '—'}</span>} />
          ))}
        </Section>
      )}
      {history.length > 0 && (
        <Section header="Ball tarixi">
          {history.slice(0, 8).map((h, i) => (
            <Cell key={i} title={h.note || h.reason} subtitle={formatDateTime(h.created_at)}
              right={<b style={{ color: h.amount < 0 ? 'var(--danger)' : '#34c759' }}>{h.amount > 0 ? '+' : ''}{h.amount}</b>} />
          ))}
        </Section>
      )}
      {!teacherView && <Section header="To'lov rejasi">
        <Cell title={planSummary(plan)} chevron onClick={editPlan} />
      </Section>}
      {!teacherView && charges.length > 0 && (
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

      {!teacherView && <Section>
        <Cell title={m.role === 'teacher' ? 'Talaba qilish' : 'Ustoz qilish'} onClick={changeRole} />
        <Cell tone="danger" title="Guruhdan chiqarish" onClick={removeFromGroup} />
      </Section>}
    </div>
  );
}
