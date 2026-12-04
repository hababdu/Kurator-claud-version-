import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useNav } from '../nav.js';
import { alertMessage, haptic } from '../tg.js';
import { Cell, Chips, Field, MainAction, Section, SwitchCell } from '../components/ui.jsx';

// PDF qo'llanmadagi chellenj turlari: tayyor shablonlar
const TEMPLATES = [
  ['neat', "Eng tartibli konspekt", "Hafta yoki bo'lim yakunida ma'noli jadval, chiroyli ajratishlar va aniq xulosa bilan yozilgan konspektlar saralanadi. Eng yaxshi 3 ta konspekt guruhda e'tirof etiladi.", 15, 3],
  ['clean', 'Toza konspekt — mustahkam ilm', "Ketma-ket belgilangan darslarda konspektni o'z vaqtida, to'liq va xulosasi bilan topshirgan talabalarga qo'shimcha ball beriladi.", 15, ''],
  ['deadline', 'Dedlaynigacha 100%', "Butun guruh belgilangan vaqtgacha vazifani topshirish marafoni. Guruhning 80–90 foizi vaqtida topshirsa, umumiy bonus ball beriladi.", 20, ''],
  ['ontime', 'Vazifani vaqtida, xotirjam', "Kechikmasdan, belgilangan dedlayn ichida vazifa bajarish intizomi rag'batlantiriladi.", 15, ''],
  ['examples', 'Konspekt + 3 ta misol', "Har bir qoida uchun o'z tasavvuridan 3 ta to'g'ri misol tuzib yozganlarga qo'shimcha ball yoziladi.", 15, ''],
  ['audio', "Ovozli jasorat", "Ovozli vazifalarni muntazam va aniq talaffuz bilan topshirgan yoki konspektni qisqa audio orqali tushuntirib bergan talabalarga ikki karra ball.", 20, ''],
  ['streak', 'Uzluksiz zanjir (Streak)', "Ketma-ket 5 ta dars davomida birorta ham konspekt va vazifani qoldirmay, o'z vaqtida topshirgan ishtirokchilarga maxsus bonus ball.", 15, '']
];

export default function ChallengeForm() {
  const nav = useNav();
  const [f, setF] = useState({ title: '', description: '', points: '15', maxWinners: '', deadline: '', tpl: '' });
  const [groups, setGroups] = useState([]);
  const [picked, setPicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = p => setF(v => ({ ...v, ...p }));

  useEffect(() => {
    api('GET', '/api/me').then(d => {
      const act = d.groups.filter(g => g.status === 'active');
      setGroups(act); setPicked(act.map(g => g.id));
    });
  }, []);
  const toggle = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));

  async function save() {
    setBusy(true);
    try {
      const { id } = await api('POST', '/api/challenges', {
        title: f.title, description: f.description, points: Number(f.points),
        maxWinners: f.maxWinners ? Number(f.maxWinners) : null, deadline: f.deadline || null, groupIds: picked
      });
      haptic.ok(); nav.pop(); nav.push('challenge', { id });
    } catch (e) { haptic.error(); alertMessage(e.message); setBusy(false); }
  }

  return (
    <div className="page has-bar">
      <h1 className="title">Yangi chellenj</h1>
      <Section header="Tayyor shablon (ixtiyoriy)">
        <Chips options={TEMPLATES.map(t => [t[0], t[1]])} value={f.tpl}
          onToggle={id => { const t = TEMPLATES.find(x => x[0] === id); set({ tpl: id, title: t[1], description: t[2], points: String(t[3]), maxWinners: String(t[4]) }); }} />
      </Section>
      <Section footer="E'lon tanlangan guruhlarga avtomatik yuboriladi. G'oliblarni har guruhning ustozi belgilaydi.">
        <Field label="Nomi" value={f.title} onChange={e => set({ title: e.target.value })} maxLength={100} />
        <Field label="Shartlari" rows={3} value={f.description} onChange={e => set({ description: e.target.value })} maxLength={1000} />
      </Section>
      <Section>
        <Field label="G'olibga ball" type="number" inputMode="numeric" value={f.points} onChange={e => set({ points: e.target.value })} />
        <Field label="G'oliblar soni (har guruhda, ixtiyoriy)" type="number" inputMode="numeric" value={f.maxWinners} onChange={e => set({ maxWinners: e.target.value })} />
        <Field label="Muddat (ixtiyoriy)" type="date" value={f.deadline} onChange={e => set({ deadline: e.target.value })} />
      </Section>
      <Section header="Guruhlar">
        {groups.length === 0 && <Cell title="Faol guruh yo'q" />}
        {groups.map(g => <SwitchCell key={g.id} title={g.title} checked={picked.includes(g.id)} onChange={() => toggle(g.id)} />)}
      </Section>
      <MainAction text="E'lon qilish" onClick={save} loading={busy} disabled={!f.title.trim() || !picked.length || !(Number(f.points) > 0)} />
    </div>
  );
}
