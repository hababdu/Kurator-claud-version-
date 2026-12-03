import { useCallback, useEffect, useMemo, useState } from 'react';
import { tg, inTelegram } from './tg.js';
import { Nav } from './nav.js';
import Home from './screens/Home.jsx';
import GroupScreen from './screens/GroupScreen.jsx';
import LessonForm from './screens/LessonForm.jsx';

const SCREENS = { home: Home, group: GroupScreen, lessonForm: LessonForm };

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
