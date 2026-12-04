import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useNav } from '../../nav.js';
import { alertMessage, confirmAction, haptic, openBotLink } from '../../tg.js';
import { Cell, Chips, Empty, Field, MainAction, Section, Spinner } from '../../components/ui.jsx';
import { KIND_LABEL, formatDateTime, fullName, signed } from '../../format.js';

export default function AssignmentReview({ assignment, onSaved }) {
  const nav = useNav();
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const [sel, setSel] = useState(null);
  const [grade, setGrade] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [botUsername, setBotUsername] = useState(null);
  const [status, setStatus] = useState(assignment.status);

  const load = useCallback(() => api('GET', `/api/assignments/${assignment.id}/submissions`).then(setItems).catch(e => setError(e.message)), [assignment.id]);
  useEffect(() => { load(); api('GET', '/api/me').then(m => setBotUsername(m.botUsername)).catch(() => {}); }, [load]);

  function open(s) { setSel(s); setGrade(s.grade === null ? '' : String(s.grade)); setFeedback(s.feedback || ''); }

  async function save() {
    const n = Number(grade);
    if (grade.trim() === '' || !Number.isInteger(n) || n < 0 || n > 100) { alertMessage("Baho 0 dan 100 gacha bo'lishi kerak"); return; }
    setBusy(true);
    try {
      const r = await api('PUT', `/api/assignments/${assignment.id}/submissions/${sel.user_id}/grade`, { grade: n, feedback });
      haptic.ok(); setSel(null); await load(); onSaved?.();
      if (r.points) alertMessage(`Saqlandi. Talabaga ${signed(r.points)} ball berildi.`);
    } catch (e) { haptic.error(); alertMessage(e.message); } finally { setBusy(false); }
  }
  async function sendFiles() {
    try { const r = await api('POST', `/api/assignments/${assignment.id}/submissions/${sel.user_id}/send-files`); alertMessage(`${r.sent} ta fayl botga yuborildi`); }
    catch (e) { alertMessage(e.message); }
  }
  async function toggleStatus() {
    const next = status === 'active' ? 'closed' : 'active';
    if (!(await confirmAction(next === 'closed' ? 'Vazifa yopilsinmi? Topshirish to‘xtaydi.' : 'Vazifa qayta ochilsinmi?'))) return;
    try { await api('PATCH', `/api/assignments/${assignment.id}`, { status: next }); setStatus(next); onSaved?.(); } catch (e) { alertMessage(e.message); }
  }
  async function attachFiles() { botUsername && openBotLink(botUsername, `t_${assignment.id}`); }

  if (error) return <div className="page"><Empty title="Topshiriqlar yuklanmadi">{error}</Empty></div>;
  if (!items) return <div className="page"><Spinner /></div>;

  if (sel) {
    return (
      <div className="page has-bar">
        <h1 className="title">{fullName(sel)}</h1>
        <p className="lead">{formatDateTime(sel.submitted_at)}{sel.on_time ? '' : ' · kechikkan'}{sel.points ? ` · ${signed(sel.points)} ball` : ''}</p>
        <Section header="Javob">
          <div className="pad" style={{ whiteSpace: 'pre-wrap' }}>{sel.answer || 'Matn yo‘q'}</div>
          {sel.files.length > 0 && <Cell title={`Fayllar (${sel.files.length})`} subtitle="Botga yuboriladi" chevron onClick={sendFiles} />}
        </Section>
        <Section header="Baho" footer="Ball = baho foizi × vazifa balli. Kechikkan ishda yarmi beriladi.">
          <Chips options={[[100, '100'], [90, '90'], [80, '80'], [70, '70'], [60, '60'], [40, '40']]} value={Number(grade)} onToggle={v => setGrade(String(v))} />
          <Field label="Baho (0–100)" type="number" min="0" max="100" value={grade} onChange={e => setGrade(e.target.value)} />
          <Field label="Ustoz izohi" rows={3} value={feedback} onChange={e => setFeedback(e.target.value)} />
        </Section>
        <Section><Cell title="Ro'yxatga qaytish" onClick={() => setSel(null)} /></Section>
        <MainAction text="Bahoni saqlash" onClick={save} loading={busy} disabled={!grade.trim()} />
      </div>
    );
  }

  return (
    <div className="page">
      <h1 className="title">{assignment.title}</h1>
      <p className="lead">{KIND_LABEL[assignment.kind]}{status === 'closed' ? ' · yopiq' : ''}</p>
      {assignment.description && <Section header="Topshiriq sharti"><div className="pad" style={{ whiteSpace: 'pre-wrap' }}>{assignment.description}</div></Section>}
      <Section header={`Yuborilgan ishlar · ${items.length}`}>
        {items.length ? items.map(s => (
          <Cell key={s.id} title={fullName(s)} subtitle={formatDateTime(s.submitted_at) + (s.on_time ? '' : ' · kechikkan')}
            right={<span className={'badge ' + (s.grade === null ? 'warn' : 'ok')}>{s.grade === null ? 'Tekshirilmagan' : s.grade + '/100'}</span>}
            chevron onClick={() => open(s)} />
        )) : <Empty title="Hali topshiriq yuborilmagan" />}
      </Section>
      <Section>
        {botUsername && <Cell title="Fayl biriktirish" subtitle={assignment.files_count ? `Hozir ${assignment.files_count} ta fayl` : 'Rasm, video, audio, fayl'} chevron onClick={attachFiles} />}
        <Cell title={status === 'active' ? 'Vazifani yopish' : 'Vazifani qayta ochish'} onClick={toggleStatus} />
        <Cell title="Vazifani o'chirish" tone="danger" onClick={async () => {
          if (!(await confirmAction("Vazifa va barcha javoblar o'chirilsinmi?"))) return;
          try { await api('DELETE', `/api/assignments/${assignment.id}`); onSaved?.(); nav.pop(); } catch (e) { alertMessage(e.message); }
        }} />
      </Section>
    </div>
  );
}
