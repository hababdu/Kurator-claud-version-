import { useState } from 'react';
import { api } from '../api.js';
import { useNav } from '../nav.js';
import { alertMessage, confirmAction, haptic } from '../tg.js';
import { Cell, Field, MainAction, Section } from '../components/ui.jsx';

// Guruh qo'shish / tahrirlash (faqat admin)
export default function GroupForm({ group, onSaved, onDeleted }) {
  const nav = useNav();
  const edit = !!group;
  const [title, setTitle] = useState(group?.title || '');
  const [chatId, setChatId] = useState(group?.chat_id ? String(group.chat_id) : '');
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    try {
      if (edit) await api('PATCH', `/api/groups/${group.id}`, { title, chatId: chatId.trim() || null });
      else await api('POST', '/api/admin/groups', { title, chatId: chatId.trim() || null });
      haptic.ok();
      onSaved && onSaved();
      nav.pop();
    } catch (e) { haptic.error(); alertMessage(e.message); setBusy(false); }
  }

  async function toggleArchive() {
    const archived = group.status === 'archived';
    if (!(await confirmAction(archived ? 'Guruh qayta faollashtirilsinmi?' : "Guruh arxivga olinsinmi? A'zolarga ko'rinmaydi, ma'lumot saqlanadi."))) return;
    try {
      await api('PATCH', `/api/groups/${group.id}`, { status: archived ? 'active' : 'archived' });
      haptic.ok(); onSaved && onSaved(); nav.pop();
    } catch (e) { haptic.error(); alertMessage(e.message); }
  }

  async function remove() {
    if (!(await confirmAction(`«${group.title}» guruhi butunlay o'chirilsinmi? Darslar, vazifalar, to'lovlar va ballar ham o'chadi. Buni qaytarib bo'lmaydi.`))) return;
    try {
      await api('DELETE', `/api/admin/groups/${group.id}`);
      haptic.ok();
      onDeleted ? onDeleted() : nav.pop();
    } catch (e) { haptic.error(); alertMessage(e.message); }
  }

  return (
    <div className="page has-bar">
      <h1 className="title">{edit ? 'Guruhni tahrirlash' : 'Yangi guruh'}</h1>
      <Section footer="Bo'sh qoldirsangiz guruh Telegramga ulanmaydi: eslatma va e'lonlar guruh chatiga yuborilmaydi. Keyinroq ID kiritib ulashingiz mumkin. Bot guruhga qo'shilsa, guruh o'zi paydo bo'ladi.">
        <Field label="Guruh nomi" value={title} onChange={e => setTitle(e.target.value)} maxLength={100} />
        <Field label="Telegram chat ID (ixtiyoriy)" inputMode="numeric" placeholder="-1001234567890" value={chatId} onChange={e => setChatId(e.target.value)} />
      </Section>
      {edit && <Section footer="Arxiv: guruh a'zolarga ko'rinmaydi, lekin ma'lumotlari saqlanadi. O'chirish: hammasi yo'qoladi.">
        {group.status !== 'pending' && <Cell title={group.status === 'archived' ? 'Qayta faollashtirish' : 'Arxivga olish'} onClick={toggleArchive} />}
        <Cell tone="danger" title="Guruhni o'chirish" onClick={remove} />
      </Section>}
      <MainAction text={edit ? 'Saqlash' : "Guruh qo'shish"} onClick={save} loading={busy} disabled={!title.trim()} />
    </div>
  );
}
