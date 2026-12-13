import { useCallback, useEffect, useMemo, useState } from 'react';
import { tg, inTelegram } from './tg.js';
import { Nav } from './nav.js';
import Home from './screens/Home.jsx';
import GroupScreen from './screens/GroupScreen.jsx';
import LessonForm from './screens/LessonForm.jsx';

import StudentScreen from './screens/StudentScreen.jsx';
import PlanForm from './screens/PlanForm.jsx';
import GroupPricing from './screens/GroupPricing.jsx';
import Challenges from './screens/Challenges.jsx';
import ChallengeForm from './screens/ChallengeForm.jsx';
import ChallengeScreen from './screens/ChallengeScreen.jsx';
import GroupForm from './screens/GroupForm.jsx';
import MemberForm from './screens/MemberForm.jsx';
import WinnerPicker from './screens/WinnerPicker.jsx';
import Attendance from './screens/Attendance.jsx';
import AssignmentForm from './screens/teacher/AssignmentForm.jsx';
import AssignmentReview from './screens/teacher/AssignmentReview.jsx';
import StudentAssignment from './screens/student/StudentAssignment.jsx';

const SCREENS = {
  home: Home, group: GroupScreen, lessonForm: LessonForm, student: StudentScreen, planForm: PlanForm,
  groupPricing: GroupPricing, groupForm: GroupForm, memberForm: MemberForm, challenges: Challenges, challengeForm: ChallengeForm, challenge: ChallengeScreen,
  winnerPicker: WinnerPicker, attendance: Attendance, assignmentForm: AssignmentForm, assignmentReview: AssignmentReview, studentAssignment: StudentAssignment
};

export default function App() {
  const [stack, setStack] = useState([{ name: 'home', props: {} }]);

  const push = useCallback((name, props = {}) => setStack(s => [...s, { name, props }]), []);
  const pop = useCallback(() => setStack(s => (s.length > 1 ? s.slice(0, -1) : s)), []);
  const nav = useMemo(() => ({ push, pop }), [push, pop]);

  // Telegram'ning o'z "Orqaga" tugmasi
  const depth = stack.length;
  useEffect(() => {
    if (!inTelegram || !tg.BackButton) return;
    if (depth > 1) tg.BackButton.show(); else tg.BackButton.hide();
    tg.BackButton.onClick(pop);
    return () => tg.BackButton.offClick(pop);
  }, [depth, pop]);

  useEffect(() => { window.scrollTo(0, 0); }, [depth]);

  const top = stack[stack.length - 1];
  const Screen = SCREENS[top.name];

  return (
    <Nav.Provider value={nav}>
      {!inTelegram && depth > 1 && (
        <div className="fallback-back" style={{ padding: '10px 16px' }}><button onClick={pop}>‹ Orqaga</button></div>
      )}
      <Screen key={stack.length + top.name} {...top.props} />
    </Nav.Provider>
  );
}
