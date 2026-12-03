import { useState } from 'react';
import { api } from '../api.js';
import { useNav } from '../nav.js';
import { alertMessage, confirmAction, haptic } from '../tg.js';
import { Cell, Field, MainAction, Section, Segmented } from '../components/ui.jsx';
import { addDaysYmd, todayYmd } from '../format.js';

export default function PlanForm({ groupId, userId, plan, defaults, onSaved }) {
  const nav = useNav();
  const [kind, setKind] = useState(plan?.kind === 'installments' ? 'parts' : 'monthly');
  const [amount, setAmount] = useState(plan?.kind === 'monthly' ? String(plan.amount) : defaults?.amount ? String(defaults.amount) : '');
  const [payDay, setPayDay] = useState(String(plan?.pay_day || defaults?.payDay || 5));
  const [items, setItems] = useState([{ amount: '', date: addDaysYmd(todayYmd(), 7) }]);
  const [busy, setBusy] = useState(false);

  const setItem = (i, patch) => setItems(l => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const addItem = () => setItems(l => [...l, { amount: l[l.length - 1].amount, date: addDaysYmd(l[l.length - 1].date, 30) }]);

  const valid = kind === 'monthly'
    ? Number(amount) > 0 && Number(payDay) >= 1 && Number(payDay) <= 28
    : items.length > 0 && items.every(x => Number(x.amount) > 0 && x.date);

  async function save() {
    if (plan && !(await confirmAction("Eski reja o'rniga yangisi qo'yiladi (to'lanmagan to'lovlar almashtiriladi). Davom etamizmi?"))) return;
    setBusy(true);
    try {
      const body = kind === 'monthly'
        ? { kind: 'monthly', amount: Number(amount), payDay: Number(payDay) }
        : { kind: 'installments', items: items.map(x => ({ amount: Number(x.amount), date: x.date })) };
      await api('PUT', `/api/admin/groups/${groupId}/students/${userId}/plan`, body);
      haptic.ok(); onSaved && onSaved(); nav.pop();
    } catch (e) { haptic.error(); alertMessage(e.message); setBusy(false); }
  }

  async function remove() {
    if (!(await confirmAction("To'lov rejasi o'chirilsinmi?"))) return;
    try { await api('DELETE', `/api/admin/groups/${groupId}/students/${userId}/plan`); haptic.ok(); onSaved && onSaved(); nav.pop(); }
    catch (e) { alertMessage(e.message); }
  }

  return (
    <div className="page has-bar">
      <h1 className="title">To'lov rejasi</h1>
      <Segmented value={kind} onChange={setKind} options={[['monthly', 'Har oy'], ['parts', "Bo'lib / bir martalik"]]} />

      {kind === 'monthly' ? (
        <Section footer="Har oy shu kuni to'lov muddati keladi. To'langach keyingi oyniki o'zi paydo bo'ladi.">
          <Field label="Oylik summa (so'm)" type="number" inputMode="numeric" value={amount} onChange={e => setAmount(e.target.value)} />
          <Field label="Oyning qaysi kuni (1–28)" type="number" inputMode="numeric" value={payDay} onChange={e => setPayDay(e.target.value)} />
        </Section>
      ) : (
        <>
          {items.map((it, i) => (
            <Section key={i} header={items.length === 1 ? "To'lov" : `${i + 1}-qism`}>
              <Field label="Summa (so'm)" type="number" inputMode="numeric" value={it.amount} onChange={e => setItem(i, { amount: e.target.value })} />
              <Field label="Muddat" type="date" value={it.date} onChange={e => setItem(i, { date: e.target.value })} />
              {items.length > 1 && <Cell title="Qismni olib tashlash" tone="danger" onClick={() => setItems(l => l.filter((_, j) => j !== i))} />}
            </Section>
          ))}
          <Section footer="Bitta qism = bir martalik to'lov."><Cell title="+ Qism qo'shish" onClick={addItem} /></Section>
        </>
      )}

      {plan && <Section><Cell title="Rejani o'chirish" tone="danger" onClick={remove} /></Section>}
      <MainAction text="Saqlash" onClick={save} loading={busy} disabled={!valid} />
    </div>
  );
}
