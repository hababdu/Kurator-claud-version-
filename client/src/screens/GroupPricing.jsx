import { useState } from 'react';
import { api } from '../api.js';
import { useNav } from '../nav.js';
import { alertMessage, choose, haptic } from '../tg.js';
import { Field, MainAction, Section } from '../components/ui.jsx';

export default function GroupPricing({ groupId, defaults, onSaved }) {
  const nav = useNav();
  const [amount, setAmount] = useState(defaults?.amount ? String(defaults.amount) : '');
  const [payDay, setPayDay] = useState(String(defaults?.payDay || 5));
  const [busy, setBusy] = useState(false);

  async function save() {
    const pick = await choose('Qo\'llash', 'Guruhdagi barcha talabalarga oylik to\'lov qo\'yiladi.', [
      { id: 'new', text: "Faqat rejasi yo'qlarga" },
      { id: 'all', text: "Hammaga (eskisini almashtirish)" }
    ]);
    if (!pick) return;
    setBusy(true);
    try {
      const r = await api('POST', `/api/admin/groups/${groupId}/plans/apply`, { amount: Number(amount), payDay: Number(payDay), overwrite: pick === 'all' });
      haptic.ok();
      alertMessage(`${r.applied ?? r.count ?? ''} talabaga qo'llandi`.trim());
      onSaved && onSaved(); nav.pop();
    } catch (e) { haptic.error(); alertMessage(e.message); setBusy(false); }
  }

  return (
    <div className="page has-bar">
      <h1 className="title">Guruh narxi</h1>
      <Section footer="Hamma talabaga bir xil oylik to'lov. Keyin kerak bo'lsa har bir talabaning rejasini alohida o'zgartirasiz.">
        <Field label="Oylik summa (so'm)" type="number" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} />
        <Field label="Oyning qaysi kuni (1–28)" type="number" inputMode="numeric" value={payDay} onChange={e => setPayDay(e.target.value)} />
      </Section>
      <MainAction text="Qo'llash" onClick={save} loading={busy} disabled={!(Number(amount) > 0)} />
    </div>
  );
}
