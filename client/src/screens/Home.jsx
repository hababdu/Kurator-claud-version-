import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useNav } from '../nav.js';
import { Avatar, Cell, Empty, RoleBadge, Section, Spinner, SwipeTabs, TabBar } from '../components/ui.jsx';
import Dashboard from './admin/Dashboard.jsx';
import MyProgress from './student/MyProgress.jsx';
import StudentOverview from './student/StudentOverview.jsx';
import Payments from './admin/Payments.jsx';
import AdminGroups from './admin/Groups.jsx';
import Stats from './admin/Stats.jsx';
import Settings from './admin/Settings.jsx';
import ChallengeList from './admin/ChallengeList.jsx';
import TeacherDashboard from './teacher/TeacherDashboard.jsx';

const TABS = [['home', 'Asosiy'], ['groups', 'Guruhlar'], ['payments', "To'lovlar"], ['stats', 'Statistika'], ['challenges', 'Chellenj'], ['settings', 'Sozlamalar']];
let lastTab = 'home'; // ekran almashganda tanlangan tab yo'qolmasin
import { fullName, formatDateTime } from '../format.js';
import { alertMessage, confirmAction, choose, haptic, inTelegram } from '../tg.js';

const ORDER = ['admin', 'teacher', 'student'];

// Foydalanuvchining rollari: admin global, ustoz/talaba guruhlardan
function rolesOf(user, groups) {
  if (user.isAdmin) return ['admin'];
  return ORDER.filter(r => groups.some(g => g.my_role === r));
}

function GroupCell({ g, onOpen }) {
  const sub = g.status === 'pending'
    ? 'Faollashtirishni kutmoqda'
    : g.next_lesson ? `Keyingi dars: ${formatDateTime(g.next_lesson)}` : `${g.students} talaba`;
  return (
    <Cell
      title={g.title}
      subtitle={sub}
      left={<Avatar name={g.title} id={g.id} />}
      right={g.status === 'pending' ? <span className="badge warn">Yangi</span> : g.my_role !== 'admin' ? <RoleBadge role={g.my_role} /> : null}
      chevron
      onClick={onOpen}
    />
  );
}

export default function Home() {
  const nav = useNav();
  const [data, setData] = useState(null);
  const [ov, setOv] = useState(null);
  const [tab, setTabState] = useState(lastTab);
  const [error, setError] = useState('');
  const setTab = t => { lastTab = t; setTabState(t); window.scrollTo(0, 0); };

  useEffect(() => {
    api('GET', '/api/me').then(d => {
      setData(d);
      if (d.user.isAdmin) api('GET', '/api/admin/overview').then(setOv).catch(() => {});
    }).catch(e => setError(e.message));
  }, []);

  if (error) return <div className="page"><Empty title="Ochib bo'lmadi">{error}</Empty></div>;
  if (!data) return <div className="page"><Spinner /></div>;

  const { user, groups } = data;
  const roles = rolesOf(user, groups);
  const pending = groups.filter(g => g.status === 'pending');
  const active = groups.filter(g => g.status === 'active');
  const open = g => nav.push('group', { id: g.id });

  async function chooseGroup(available) {
    if (!inTelegram) {
      const menu = available.map((g, i) => `${i + 1}. ${g.title}`).join('\n');
      const answer = window.prompt(`Guruh raqamini tanlang:\n${menu}`);
      const index = Number(answer) - 1;
      return Number.isInteger(index) && index >= 0 && index < available.length ? String(available[index].id) : null;
    }
    for (const group of available) {
      const picked = await choose('Guruhni tanlang', group.title, [
        { id: String(group.id), text: 'Shu guruhni tanlash' },
        { id: '__next', text: 'Keyingi guruh' }
      ]);
      if (picked && picked !== '__next') return picked;
      if (!picked) return null;
    }
    return null;
  }

  async function switchRoleMode() {
    const available = groups.filter(g => g.status === 'active' && g.is_member);
    if (!available.length) {
      alertMessage("Ustoz yoki talaba rejimiga o'tish uchun avval faol guruh a'zosi bo'lishingiz kerak.");
      return;
    }
    const groupId = await chooseGroup(available);
    if (!groupId) return;
    const group = available.find(g => String(g.id) === groupId);
    const roleChoices = [
      { id: 'teacher', text: 'Ustoz' },
      { id: 'student', text: 'Talaba' }
    ];
    const role = await choose(group.title, "Qaysi rolga o'tmoqchisiz?", roleChoices);
    if (!role) return;
    if (!(await confirmAction("Admin huquqlari vaqtincha o'chadi. Istalgan payt profilingizdan admin rejimini qayta yoqishingiz mumkin. Davom etasizmi?"))) return;
    try {
      await api('PUT', '/api/me/role-mode', { groupId: Number(groupId), role });
      haptic.ok();
      window.location.reload();
    } catch (e) { alertMessage(e.message); }
  }

  async function restoreAdminRole() {
    if (!(await confirmAction("Admin rejimini qayta yoqmoqchimisiz?"))) return;
    try {
      await api('POST', '/api/me/admin');
      haptic.ok();
      window.location.reload();
    } catch (e) { alertMessage(e.message); }
  }

  const teaching = groups.filter(g => g.my_role === 'teacher' && g.status === 'active').map(g => g.title);
  const studying = groups.filter(g => g.my_role === 'student' && g.status === 'active').map(g => g.title);

  if (user.isAdmin && tab !== 'home') {
    return (
      <div className="page has-tabs">
        <SwipeTabs ids={TABS.map(t => t[0])} value={tab} onChange={setTab}>
          {tab === 'groups' && <AdminGroups />}
          {tab === 'payments' && <Payments />}
          {tab === 'stats' && <Stats />}
          {tab === 'challenges' && <ChallengeList isAdmin />}
          {tab === 'settings' && <Settings />}
        </SwipeTabs>
        <TabBar tabs={TABS} tab={tab} onChange={setTab} />
      </div>
    );
  }

  return (
    <div className={'page' + (user.isAdmin ? ' has-tabs' : '')}>
      <SwipeTabs ids={TABS.map(t => t[0])} value={tab} onChange={setTab} disabled={!user.isAdmin}>
      {/* Men kimman: ism, @username va rol */}
      <Section footer={user.isAdmin ? "Siz adminsiz: guruhlarni faollashtirasiz, ustoz tayinlaysiz va hammasini ko'rasiz." : null}>
        <div className="me">
          <Avatar name={fullName(user)} id={user.id} large />
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="me-name">{fullName(user)}</div>
            {user.username && <div className="me-sub">@{user.username}</div>}
            <div className="me-roles">
              {roles.length ? roles.map(r => <RoleBadge key={r} role={r} />) : <span className="badge muted">Guruhga qo'shilmagan</span>}
            </div>
          </div>
        </div>
        {user.isAdmin && <Cell title="Ustoz yoki talaba rejimiga o'tish" subtitle="Admin huquqlari vaqtincha o'chadi; keyin o'zingiz qayta yoqasiz" onClick={switchRoleMode} />}
        {!user.isAdmin && user.canRestoreAdmin && <Cell title="Admin rejimini qayta yoqish" subtitle="Admin huquqlaringizni tiklang" onClick={restoreAdminRole} />}
        {!user.isAdmin && teaching.length > 0 && <Cell title="Ustoz sifatida" subtitle={teaching.join(', ')} />}
        {!user.isAdmin && studying.length > 0 && <Cell title="Talaba sifatida" subtitle={studying.join(', ')} />}
      </Section>

      {user.isAdmin && ov && <Dashboard ov={ov} setTab={setTab} />}
      {!user.isAdmin && roles.includes('teacher') && <TeacherDashboard />}
      {!user.isAdmin && roles.includes('student') && <><StudentOverview /><MyProgress /></>}

      {pending.length > 0 && (
        <Section header="Yangi guruhlar" footer="Bot guruhga qo'shildi. Nomini tekshirib, faollashtiring va ustozni tayinlang.">
          {pending.map(g => <GroupCell key={g.id} g={g} onOpen={() => open(g)} />)}
        </Section>
      )}

      {active.length > 0 && (
        <Section header="Guruhlar">
          {active.map(g => <GroupCell key={g.id} g={g} onOpen={() => open(g)} />)}
        </Section>
      )}

      {!user.isAdmin && groups.length > 0 && (
        <Section><Cell title="Chellenjlar" chevron onClick={() => nav.push('challenges', { isAdmin: false })} /></Section>
      )}
      {user.isAdmin && <TabBar tabs={TABS} tab={tab} onChange={setTab} />}

      {groups.length === 0 && (user.isAdmin
        ? <Empty title="Hali guruh yo'q">Botni Telegram guruhiga qo'shing va guruh adminiga aylantiring. Guruh shu yerda paydo bo'ladi.</Empty>
        : <Empty title="Siz hali guruhga qo'shilmagansiz">Guruhga kirganingizdan keyin u shu yerda ko'rinadi.</Empty>)}
      </SwipeTabs>
    </div>
  );
}
