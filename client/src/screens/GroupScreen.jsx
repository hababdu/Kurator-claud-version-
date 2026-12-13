import { useCallback, useEffect, useState } from 'react';
import { prefetch } from '../hooks.js';
import { api } from '../api.js';
import { useNav } from '../nav.js';
import { alertMessage, choose, confirmAction, haptic } from '../tg.js';
import { Avatar, Cell, Empty, Field, MainAction, RoleBadge, Section, Segmented, Spinner, SwipeTabs } from '../components/ui.jsx';
import { LESSON_STATUS, ROLE_LABEL, formatDateTime, fullName, money } from '../format.js';
import TeacherAssignments from './teacher/TeacherAssignments.jsx';
import Leaderboard from './Leaderboard.jsx';
import StudentAssignments from './student/StudentAssignments.jsx';

const GROUP_TABS = ['lessons', 'assignments', 'rating', 'members'];

export default function GroupScreen({ id, tab: initialTab }) {
  const nav = useNav();
  const [group, setGroup] = useState(null);
  const [lessons, setLessons] = useState([]);
  const [tab, setTab] = useState(initialTab || 'lessons');
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const g = await api('GET', `/api/groups/${id}`);
      setGroup(g);
      setTitle(g.title);
      setLessons(g.status === 'active' ? await api('GET', `/api/groups/${id}/lessons`) : []);
    } catch (e) { setError(e.message); }
  }, [id]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { prefetch(`/api/groups/${id}/assignments`); prefetch(`/api/groups/${id}/leaderboard?period=all`); }, [id]);

  if (error) return <div className="page"><Empty title="Ochib bo'lmadi">{error}</Empty></div>;
  if (!group) return <div className="page"><Spinner /></div>;

  const isAdmin = group.my_role === 'admin';
  const canManage = isAdmin || group.my_role === 'teacher';
  const pending = group.status === 'pending';

  async function activate() {
    setBusy(true);
    try {
      await api('PATCH', `/api/groups/${id}`, { title, status: 'active' });
      haptic.ok();
      await load();
    } catch (e) { haptic.error(); alertMessage(e.message); }
    setBusy(false);
  }

  async function rollCall() {
    if (!(await confirmAction("Guruh chatiga «Men shu guruhdaman» tugmali xabar yuborilsinmi?"))) return;
    try { await api('POST', `/api/groups/${id}/roll-call`); haptic.ok(); alertMessage('Xabar guruhga yuborildi. A\'zolar tugmani bossa, shu yerda paydo bo\'ladi.'); }
    catch (e) { haptic.error(); alertMessage(e.message); }
  }

  async function memberMenu(m) {
    if (!isAdmin) return;
    const next = m.role === 'teacher' ? 'student' : 'teacher';
    const options = [
      { id: next, text: next === 'teacher' ? 'Ustoz qilish' : 'Talaba qilish' },
      { id: m.is_admin ? 'remove_admin' : 'make_admin', text: m.is_admin ? 'Adminlikni olib tashlash' : 'Admin qilish' }
    ];
    const pick = await choose(fullName(m), `Hozirgi rol: ${m.is_admin ? 'Admin' : ROLE_LABEL[m.role]}`, options);
    if (!pick) return;
    try {
      if (pick === 'make_admin' || pick === 'remove_admin') {
        await api('PUT', `/api/users/${m.user_id}/admin`, { isAdmin: pick === 'make_admin' });
      } else {
        await api('PUT', `/api/groups/${id}/members/${m.user_id}/role`, { role: pick });
      }
      haptic.ok();
      await load();
    } catch (e) { alertMessage(e.message); }
  }

  const upcoming = lessons.filter(l => l.status === 'planned' && new Date(l.starts_at) >= new Date()).reverse();
  const past = lessons.filter(l => !upcoming.includes(l));
  const teachers = group.members.filter(m => m.role === 'teacher');
  const students = group.members.filter(m => m.role === 'student');

  const lessonCell = l => (
    <Cell key={l.id} title={l.title}
      subtitle={[formatDateTime(l.starts_at), l.topic].filter(Boolean).join(' · ')}
      right={l.status !== 'planned' ? <span className={'badge ' + (l.status === 'cancelled' ? 'muted' : '')}>{LESSON_STATUS[l.status]}</span> : null}
      chevron={canManage}
      onClick={canManage ? () => nav.push('lessonForm', { groupId: id, lesson: l }) : undefined} />
  );

  const memberCell = m => (
    <Cell key={m.user_id} title={fullName(m)}
      subtitle={[m.username ? '@' + m.username : null, m.user_id === group.my_user_id ? 'Siz' : null].filter(Boolean).join(' · ') || null}
      left={<Avatar name={fullName(m)} id={m.user_id} small />}
      right={<RoleBadge role={m.is_admin ? 'admin' : m.role} />}
      chevron={isAdmin || (canManage && m.role === 'student' && !m.is_admin)} onClick={isAdmin ? () => (m.role === 'student' && !m.is_admin ? nav.push('student', { groupId: id, userId: m.user_id }) : memberMenu(m)) : canManage && m.role === 'student' && !m.is_admin ? () => nav.push('student', { groupId: id, userId: m.user_id, teacherView: true }) : undefined} />
  );

  return (
    <div className={'page' + (pending || (canManage && tab === 'lessons') ? ' has-bar' : '')}>
      <h1 className="title">{group.title}</h1>
      <p className="lead">
        {pending ? 'Faollashtirilmagan guruh' : `${students.length} talaba · ${teachers.length} ustoz`}
        <span className="dot-sep">·</span>Siz: <RoleBadge role={group.my_role} />
      </p>

      {pending ? (
        <>
          <Section header="Guruh nomi" footer="Guruhni faollashtirgach a'zolar uni o'z ro'yxatida ko'radi. Ustozni «A'zolar» ro'yxatidan tayinlaysiz.">
            <Field label="Nomi" value={title} onChange={e => setTitle(e.target.value)} maxLength={100} />
          </Section>
          <Section header={`A'zolar (${group.members.length})`}>
            {group.members.length ? group.members.map(memberCell) : <Cell title="Hozircha a'zo yo'q" subtitle="Odamlar guruhga kirgach yoki yozgach shu yerda paydo bo'ladi" />}
          </Section>
          <MainAction text="Guruhni faollashtirish" onClick={activate} loading={busy} disabled={!title.trim()} />
        </>
      ) : (
        <SwipeTabs ids={GROUP_TABS} value={tab} onChange={setTab}
          header={<Segmented value={tab} onChange={t => { haptic.tap(); setTab(t); }}
            options={[['lessons', 'Darslar'], ['assignments', 'Vazifalar'], ['rating', 'Reyting'], ['members', "A'zolar"]]} />}>

          {tab === 'lessons' && (
            <>
              {lessons.length === 0 && <Empty title="Darslar yo'q">{canManage ? 'Pastdagi tugma bilan birinchi darsni qo\'shing.' : 'Ustoz dars qo\'shgach shu yerda ko\'rinadi.'}</Empty>}
              {upcoming.length > 0 && <Section header="Kelgusi darslar">{upcoming.map(lessonCell)}</Section>}
              {past.length > 0 && <Section header="O'tgan darslar">{past.map(lessonCell)}</Section>}
              {canManage && <MainAction text="Yangi dars" onClick={() => nav.push('lessonForm', { groupId: id })} />}
            </>
          )}

          {tab === 'assignments' && (canManage ? <TeacherAssignments groupId={id} canManage={canManage} /> : <StudentAssignments groupId={id} />)}

          {tab === 'rating' && <><Leaderboard groupId={id} canManage={canManage} /><Section><Cell title="Chellenjlar" chevron onClick={() => nav.push('challenges', { isAdmin })} /></Section></>}

          {tab === 'members' && (
            <>
              {canManage && <Section footer="Telegram guruhdagi eski a'zolarni bot o'zi ko'ra olmaydi. Guruhga tugmali xabar yuboriladi: bosgan odam ro'yxatga yoziladi.">
                <Cell title="A'zolarni ro'yxatga olish" subtitle="Guruhga «Men shu guruhdaman» tugmasini yuborish" chevron onClick={rollCall} />
              </Section>}
              {teachers.length > 0 && <Section header="Ustozlar">{teachers.map(memberCell)}</Section>}
              {isAdmin && <Section>
                <Cell title="Guruhni tahrirlash" subtitle="Nomi, Telegram chat, o'chirish" chevron onClick={() => nav.push('groupForm', { group, onSaved: load, onDeleted: () => { nav.pop(); nav.pop(); } })} />
                <Cell title="A'zo qo'shish" chevron onClick={() => nav.push('memberForm', { groupId: id, onSaved: load })} />
              </Section>}
              {isAdmin && <Section><Cell title="To'lov narxi (butun guruhga)" subtitle={group.defaults?.amount ? `${money(group.defaults.amount)} so'm · har oy ${group.defaults.payDay}-kuni` : 'Belgilanmagan'} chevron onClick={() => nav.push('groupPricing', { groupId: id, defaults: group.defaults, onSaved: load })} /></Section>}
              <Section header="Talabalar" footer={isAdmin ? "Talabani bosib statistika va to'lovlarini ko'rasiz." : null}>
                {students.length ? students.map(memberCell) : <Cell title="Talabalar yo'q" />}
              </Section>
            </>
          )}
        </SwipeTabs>
      )}
    </div>
  );
}
