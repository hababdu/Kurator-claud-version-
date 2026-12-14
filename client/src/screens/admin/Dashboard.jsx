import { useNav } from '../../nav.js';
import { Avatar, Cell, Section, Tile, Tiles } from '../../components/ui.jsx';
import { flagLabel, money } from '../../format.js';
import { fullName } from '../../format.js';

export function AtRiskCell({ m, onOpen }) {
  return (
    <Cell title={fullName(m)}
      subtitle={`${m.groupTitle} · ${m.flags.map(f => flagLabel(f, m)).join(', ')}`}
      left={<Avatar name={fullName(m)} id={m.userId} small />}
      chevron onClick={onOpen} />
  );
}

export default function Dashboard({ ov, setTab }) {
  const nav = useNav();
  const p = ov.payments;
  return (
    <>
      <Tiles>
        <Tile value={ov.students} label="Talabalar" />
        <Tile value={ov.groupsActive} label="Faol guruhlar" onClick={() => setTab('groups')} />
        <Tile value={ov.groupsPending} label="Tasdiq kutayotgan" tone={ov.groupsPending ? 'warn' : null} onClick={() => setTab('groups')} />
        <Tile value={ov.lessonsToday} label="Bugungi darslar" />
        <Tile value={ov.challengesActive} label="Faol chellenjlar" onClick={() => nav.push('challenges', { isAdmin: true })} />
        <Tile value={p.overdueCount} label={p.overdueCount ? `Kechikkan · ${money(p.overdueSum)} so'm` : "Kechikkan to'lov"} tone={p.overdueCount ? 'bad' : 'ok'} onClick={() => setTab('payments')} />
        <Tile value={p.soonCount} label="7 kunda to'lanadi" tone={p.soonCount ? 'warn' : null} onClick={() => setTab('payments')} />
      </Tiles>
      <Section>
        <Cell title="Chellenjlar" subtitle={ov.challengesActive ? `${ov.challengesActive} ta faol` : 'Yangi chellenj yaratish va g‘oliblarni aniqlash'} chevron onClick={() => nav.push('challenges', { isAdmin: true })} />
      </Section>
      <Section header="To‘lovlar nazorati">
        <Cell title={`${money(p.soonSum)} so'm`} subtitle="Keyingi 7 kun ichida kutilayotgan to‘lovlar" onClick={() => setTab('payments')} />
        <Cell title={`${money(p.overdueSum)} so'm`} subtitle={`${p.overdueCount} ta kechikkan to‘lov`} onClick={() => setTab('payments')} />
      </Section>
      <Section header="Shu oy tushum">
        <Cell title={`${money(p.paidMonthSum)} so'm`} subtitle={p.noPlanCount ? `${p.noPlanCount} talabaga to'lov rejasi qo'yilmagan` : "Hammada to'lov rejasi bor"} />
      </Section>
      {ov.atRisk.length > 0 && (
        <Section header={`E'tibor kerak (${ov.atRiskCount})`}
          footer={ov.atRiskCount > ov.atRisk.length ? "Hammasi «Statistika» bo'limida" : null}>
          {ov.atRisk.map(m => <AtRiskCell key={m.groupId + '-' + m.userId} m={m} onOpen={() => nav.push('student', { groupId: m.groupId, userId: m.userId })} />)}
        </Section>
      )}
    </>
  );
}
