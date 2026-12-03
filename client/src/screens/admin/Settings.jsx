import { useEffect, useState } from 'react';
import { api } from '../../api.js';
import { alertMessage, haptic } from '../../tg.js';
import { Chips, Field, MainAction, Section, Spinner, SwitchCell } from '../../components/ui.jsx';

export default function Settings() {
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api('GET', '/api/admin/settings').then(setS).catch(e => alertMessage(e.message)); }, []);
  if (!s) return <Spinner />;
  const set = patch => setS(v => ({ ...v, ...patch }));
  const toggleDay = d => set({ remindBefore: s.remindBefore.includes(d) ? s.remindBefore.filter(x => x !== d) : [...s.remindBefore, d] });

  async function save() {
    setBusy(true);
    try {
      setS(await api('PUT', '/api/admin/settings', s));
      haptic.ok();
      alertMessage('Saqlandi');
    } catch (e) { haptic.error(); alertMessage(e.message); }
    setBusy(false);
  }

  return (
    <>
      <h1 className="title">Sozlamalar</h1>
      <Section header="To'lov eslatmalari" footer="Eslatma faqat botga /start bosgan talabaga shaxsiy xabar bo'lib boradi.">
        <div className="pad muted-text">Muddatdan necha kun oldin eslatilsin</div>
        <Chips options={[7, 5, 3, 2, 1].map(d => [d, `${d} kun`])} value={s.remindBefore} onToggle={toggleDay} />
        <SwitchCell title="Muddat kuni" checked={s.remindOnDue} onChange={v => set({ remindOnDue: v })} />
        <div className="pad muted-text">Kechikkanda takrorlash</div>
        <Chips options={[[0, "O'chiq"], [1, 'Har kun'], [3, '3 kunda'], [7, 'Haftada']]} value={s.overdueEvery} onToggle={v => set({ overdueEvery: v })} />
        <Field label="Yuborish soati (0–23)" type="number" inputMode="numeric" value={s.remindHour} onChange={e => set({ remindHour: e.target.value })} />
      </Section>
      <Section header="Statistika chegaralari">
        <Field label="Davomat shundan past bo'lsa «past» (%)" type="number" inputMode="numeric" value={s.attMin} onChange={e => set({ attMin: e.target.value })} />
        <Field label="Necha kun jim bo'lsa «faol emas»" type="number" inputMode="numeric" value={s.inactiveDays} onChange={e => set({ inactiveDays: e.target.value })} />
      </Section>
      <Section header="Admin uchun">
        <SwitchCell title="Kunlik hisobot" subtitle="Har kuni botda: kechikkanlar va e'tibor kerak talabalar" checked={s.adminDigest} onChange={v => set({ adminDigest: v })} />
      </Section>
      <MainAction text="Saqlash" onClick={save} loading={busy} lifted />
    </>
  );
}
