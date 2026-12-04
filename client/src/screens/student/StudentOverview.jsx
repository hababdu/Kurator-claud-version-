import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useNav } from '../../nav.js';
import { openBotLink } from '../../tg.js';
import { Cell, Section, Tile, Tiles } from '../../components/ui.jsx';
import { ATT_STATUS, KIND_LABEL, formatDateTime, formatDay, money } from '../../format.js';

// Talabaning bosh sahifasi: keyingi dars, muddatlar, davomat, o'z to'lovlari
export default function StudentOverview() {
  const nav = useNav();
  const [d, setD] = useState(null);
  useEffect(() => { api('GET', '/api/me/overview').then(setD).catch(() => setD(null)); }, []);
  if (!d) return null;
  const owed = d.payments.overdue.reduce((n, c) => n + Number(c.amount), 0);
  const nextPay = d.payments.upcoming[0];

  return (
    <>
      {!d.botStarted && d.botUsername && (
        <Section header="Eslatmalar o'chiq" footer="Dars, vazifa muddati va to'lov eslatmalari shaxsiy xabar bo'lib keladi. Buning uchun botni bir marta ishga tushiring.">
          <Cell title="Botni ishga tushirish" subtitle="Eslatmalarni yoqish" chevron onClick={() => openBotLink(d.botUsername, 'hi')} />
        </Section>
      )}

      {d.lessons.length > 0 && (
        <Section header="Keyingi darslar">
          {d.lessons.map(l => <Cell key={l.id} title={l.title} subtitle={`${l.group_title} · ${formatDateTime(l.starts_at)}`}
            chevron onClick={() => nav.push('group', { id: l.group_id })} />)}
        </Section>
      )}

      {d.deadlines.length > 0 && (
        <Section header="Vazifa muddatlari" footer="Bajarilmagan vazifalar. Bosib topshiring.">
          {d.deadlines.map(a => (
            <Cell key={a.id} title={a.title} subtitle={`${a.group_title} · ${KIND_LABEL[a.kind]} · ${formatDateTime(a.due_at)}`}
              right={<span className={'badge ' + (a.overdue && !a.extended ? 'bad' : 'warn')}>{a.overdue && !a.extended ? "Muddat o'tgan" : 'Bajarilmagan'}</span>}
              chevron onClick={() => nav.push('group', { id: a.group_id, tab: 'assignments' })} />
          ))}
        </Section>
      )}

      {(d.payments.overdue.length > 0 || nextPay) && (
        <Section header="To'lovlar">
          {d.payments.overdue.map(c => (
            <Cell key={c.id} title={`${c.title} · ${money(c.amount)} so'm`} subtitle={`${c.group_title} · muddat ${formatDay(c.due_date)}`}
              right={<span className="badge bad">Kechikkan</span>} />
          ))}
          {d.payments.upcoming.map(c => (
            <Cell key={c.id} title={`${c.title} · ${money(c.amount)} so'm`} subtitle={`${c.group_title} · muddat ${formatDay(c.due_date)}`}
              right={<span className="badge muted">Kutilmoqda</span>} />
          ))}
        </Section>
      )}
      {owed > 0 && <p className="muted-text pad">Jami qarz: {money(owed)} so'm. To'lov bo'yicha kuratorga murojaat qiling.</p>}

      {d.attendance.length > 0 && (
        <>
          <Tiles>
            {d.attendance.map(a => (
              <Tile key={a.groupId} value={a.pct === null ? '—' : a.pct + '%'} label={`Davomat · ${a.attended}/${a.lessons} dars`}
                tone={a.pct === null ? null : a.pct < 60 ? 'bad' : a.pct < 80 ? 'warn' : 'ok'} />
            ))}
          </Tiles>
          {d.recent.length > 0 && (
            <Section header="Oxirgi darslarim">
              {d.recent.map(l => (
                <Cell key={l.id} title={l.title} subtitle={`${l.group_title} · ${formatDateTime(l.starts_at)}`}
                  right={<span className={'badge ' + (l.status === 'present' ? 'ok' : l.status === 'late' ? 'warn' : 'bad')}>{ATT_STATUS[l.status || 'absent']}</span>} />
              ))}
            </Section>
          )}
        </>
      )}
    </>
  );
}
