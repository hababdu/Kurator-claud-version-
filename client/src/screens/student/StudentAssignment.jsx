import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useNav } from '../../nav.js';
import { alertMessage, confirmAction, haptic, openBotLink } from '../../tg.js';
import { Cell, Field, MainAction, Section, Spinner } from '../../components/ui.jsx';
import { KIND_LABEL, formatDateTime, signed } from '../../format.js';

const HINT = {
  written: 'Javobni matn bilan yozing yoki rasm/fayl yuboring.',
  audio: "Javobingizni audio/ovozli xabar qilib botga yuboring (pastdagi tugma).",
  test: 'Natijangiz skrinshotini yoki javobingizni yuboring.',
  reading: "Qisqa tahlil yozing yoki so'zlarni botga ovozli yuboring."
};

export default function StudentAssignment({ assignment, onSaved }) {
  const nav = useNav();
  const [me, setMe] = useState(null);
  const [botUsername, setBotUsername] = useState(null);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [r, m] = await Promise.all([api('GET', `/api/assignments/${assignment.id}/my-submission`), api('GET', '/api/me')]);
    setMe(r); setBotUsername(m.botUsername); setAnswer(a => a || r.submission?.answer || '');
  }, [assignment.id]);
  useEffect(() => { load().catch(e => alertMessage(e.message)); }, [load]);
  if (!me) return <div className="page"><Spinner /></div>;

  const { submission: sub, blocked, extended } = me;
  const lateNow = assignment.due_at && new Date(assignment.due_at) < new Date();

  async function submit() {
    if (!(await confirmAction('Javobni yuborasizmi?'))) return;
    setBusy(true);
    try { await api('POST', `/api/assignments/${assignment.id}/submissions`, { answer }); haptic.ok(); onSaved?.(); nav.pop(); }
    catch (e) { haptic.error(); alertMessage(e.message); } finally { setBusy(false); }
  }
  async function joker() {
    if (!(await confirmAction("Joker ishlatilsinmi? Muddat bu vazifa uchun uzaytiriladi, ball yechiladi."))) return;
    try { const r = await api('POST', `/api/assignments/${assignment.id}/joker`); haptic.ok(); alertMessage(`Joker ishlatildi (−${r.cost} ball). Endi topshirishingiz mumkin.`); onSaved?.(); load(); }
    catch (e) { haptic.error(); alertMessage(e.message); }
  }
  async function getFiles() {
    try { const r = await api('POST', `/api/assignments/${assignment.id}/send-files`); alertMessage(`${r.sent} ta fayl botga yuborildi`); }
    catch (e) { alertMessage(e.message); }
  }

  return (
    <div className="page has-bar">
      <h1 className="title">{assignment.title}</h1>
      <p className="lead">{KIND_LABEL[assignment.kind]}{assignment.due_at ? ` · muddat ${formatDateTime(assignment.due_at)}` : ''}</p>

      <Section header="Topshiriq sharti">
        <div className="pad" style={{ whiteSpace: 'pre-wrap' }}>{assignment.description || 'Topshiriq sharti kiritilmagan.'}</div>
        {me.assignment.files_count > 0 && <Cell title={`Ustoz fayllari (${me.assignment.files_count})`} subtitle="Botga yuboriladi" chevron onClick={getFiles} />}
      </Section>

      {sub && sub.grade !== null && (
        <Section header="Ustoz bahosi">
          <Cell title={`${sub.grade}/100${sub.points ? ` · ${signed(sub.points)} ball` : ''}`} subtitle={sub.feedback || 'Izoh berilmagan'} />
        </Section>
      )}
      {sub && sub.grade === null && <Section><Cell title="Javobingiz yuborilgan" subtitle="Ustoz tekshirishini kuting" right={sub.on_time ? null : <span className="badge warn">Kechikkan</span>} /></Section>}

      {blocked ? (
        <Section footer="Joker ball evaziga muddatni uzaytiradi. Ballaringiz profilingizda.">
          <Cell title="Topshirish yopilgan" subtitle={lateNow ? 'Muddat tugagan' : 'Vazifa yopilgan'} />
          {lateNow && assignment.status === 'active' && <Cell title="🃏 Joker ishlatish" onClick={joker} chevron />}
        </Section>
      ) : (
        <>
          {extended && <Section><Cell title="🃏 Joker ishlatilgan" subtitle="Muddat bu vazifa uchun uzaytirilgan" /></Section>}
          <Section header={sub ? 'Javobni yangilash' : 'Javobingiz'} footer={HINT[assignment.kind]}>
            <Field label="Javob matni" rows={6} value={answer} onChange={e => setAnswer(e.target.value)} />
            {botUsername && <Cell title="📎 Rasm / video / audio / fayl yuborish" subtitle={sub?.files?.length ? `Hozir ${sub.files.length} ta fayl bor` : 'Bot orqali yuboriladi'} chevron
              onClick={() => openBotLink(botUsername, `s_${assignment.id}`)} />}
          </Section>
          {sub?.files?.length > 0 && <Cell title="Fayllarni yangilash uchun qaytib kiring" subtitle="Botga fayl yuborgach shu sahifani qayta oching" onClick={load} />}
          <MainAction text={sub ? 'Javobni yangilash' : 'Vazifani yuborish'} onClick={submit} loading={busy} disabled={!answer.trim() && !sub?.files?.length} />
        </>
      )}
    </div>
  );
}
