import { useEffect, useLayoutEffect, useRef } from 'react';
import { tg, inTelegram, haptic } from '../tg.js';
import { ROLE_LABEL } from '../format.js';

const COLORS = ['#e17076', '#faa774', '#a695e7', '#7bc862', '#6ec9cb', '#65aadd', '#ee7aae'];

export function Avatar({ name, id = 0, small, large }) {
  const initials = String(name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  return <div className={'avatar' + (small ? ' sm' : '') + (large ? ' lg' : '')} style={{ background: COLORS[Math.abs(id) % COLORS.length] }}>{initials}</div>;
}

export function Section({ header, footer, children }) {
  return (
    <div className="section">
      {header && <div className="section-header">{header}</div>}
      <div className="section-body">{children}</div>
      {footer && <div className="section-footer">{footer}</div>}
    </div>
  );
}

const Chevron = () => (
  <svg className="chev" viewBox="0 0 8 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1 1l6 6-6 6" />
  </svg>
);

export function Cell({ title, subtitle, left, right, chevron, onClick, tone }) {
  const cls = 'cell' + (left ? ' has-left' : '') + (tone ? ' ' + tone : '');
  const body = (
    <>
      {left}
      <div className="cell-main">
        <div className="cell-title">{title}</div>
        {subtitle && <div className="cell-sub">{subtitle}</div>}
      </div>
      {(right || chevron) && <div className="cell-right">{right}{chevron && <Chevron />}</div>}
    </>
  );
  return onClick
    ? <button className={cls} onClick={onClick}>{body}</button>
    : <div className={cls}>{body}</div>;
}

// Rol belgisi: Admin / Ustoz / Talaba (har birining o'z rangi bor)
export const RoleBadge = ({ role }) => <span className={'badge role-' + role}>{ROLE_LABEL[role] || role}</span>;

// Telegramdagi kabi: ekranni chapga/o'ngga surib bo'limlar orasida o'tish
const NO_SWIPE = 'input, textarea, select, [data-noswipe]';

function scrollsSideways(el, stop) {
  for (; el && el !== stop; el = el.parentElement) {
    const o = getComputedStyle(el).overflowX;
    if ((o === 'auto' || o === 'scroll') && el.scrollWidth > el.clientWidth) return true;
  }
  return false;
}

export function SwipeTabs({ ids, value, onChange, disabled, children }) {
  const root = useRef(null);
  const start = useRef(null);
  const prev = useRef(value);

  // Bo'lim almashganda tarkib surilgan tomondan silliq kirib keladi
  useLayoutEffect(() => {
    const from = ids.indexOf(prev.current), to = ids.indexOf(value);
    prev.current = value;
    if (from < 0 || to < 0 || from === to || !root.current || !root.current.animate) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    root.current.animate(
      [{ transform: `translateX(${to > from ? 36 : -36}px)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }],
      { duration: 220, easing: 'cubic-bezier(.2,.8,.3,1)' });
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const onStart = e => {
    const t = e.touches[0];
    start.current = disabled || e.touches.length > 1 || t.clientX < 20 || e.target.closest(NO_SWIPE) || scrollsSideways(e.target, root.current)
      ? null : { x: t.clientX, y: t.clientY };
  };
  const onEnd = e => {
    const s0 = start.current; start.current = null;
    if (!s0) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s0.x, dy = t.clientY - s0.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    const next = ids[ids.indexOf(value) + (dx < 0 ? 1 : -1)];
    if (next === undefined) return;
    e.stopPropagation(); // ichki bo'lim o'tkazsa, tashqi bo'lim o'tmaydi; chetiga yetganda tashqisi o'tadi
    haptic.tap();
    onChange(next);
  };

  return (
    <div ref={root} className="swipe" onTouchStart={onStart} onTouchEnd={onEnd} onTouchCancel={() => { start.current = null; }}>
      {children}
    </div>
  );
}

export function Segmented({ options, value, onChange }) {
  return (
    <div className="seg">
      {options.map(([id, label]) => (
        <button key={id} className={value === id ? 'on' : ''} onClick={() => onChange(id)}>{label}</button>
      ))}
    </div>
  );
}

export function Field({ label, ...props }) {
  return (
    <label className="field">
      <span>{label}</span>
      {props.rows ? <textarea {...props} /> : <input {...props} />}
    </label>
  );
}

export function Tile({ value, label, tone, onClick }) {
  return (
    <button className={'tile' + (tone ? ' ' + tone : '')} onClick={onClick} disabled={!onClick}>
      <div className="tile-value">{value}</div>
      <div className="tile-label">{label}</div>
    </button>
  );
}

export const Tiles = ({ children }) => <div className="tiles">{children}</div>;

export const Switch = ({ on }) => <span className={'switch' + (on ? ' on' : '')}><i /></span>;

export const SwitchCell = ({ title, subtitle, checked, onChange }) =>
  <Cell title={title} subtitle={subtitle} right={<Switch on={checked} />} onClick={() => onChange(!checked)} />;

// Bir nechta variantdan tanlash (value massiv bo'lsa ko'p tanlov)
export function Chips({ options, value, onToggle }) {
  const on = v => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <div className="chips">
      {options.map(([v, label]) => (
        <button key={v} className={'chip' + (on(v) ? ' on' : '')} onClick={() => onToggle(v)}>{label}</button>
      ))}
    </div>
  );
}

const ICONS = {
  home: <><path d="M3 11l9-8 9 8" /><path d="M5 10v10h14V10" /></>,
  payments: <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></>,
  stats: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  challenges: <><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0V4z" /><path d="M17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3" /></>,
  settings: <><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></>
};

export function TabBar({ tabs, tab, onChange }) {
  return (
    <nav className="tabbar">
      {tabs.map(([id, label]) => (
        <button key={id} className={tab === id ? 'on' : ''} onClick={() => onChange(id)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{ICONS[id]}</svg>
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}

export const Spinner = () => <div className="spinner" />;
export const Empty = ({ title, children }) => <div className="empty"><b>{title}</b>{children}</div>;

// Asosiy tugma: Telegramda — pastdagi native MainButton, brauzerda — oddiy pastki tugma
export function MainAction({ text, onClick, loading, disabled, lifted }) {
  const native = inTelegram && !!tg.MainButton;
  const handler = useRef(onClick);
  handler.current = onClick;

  useEffect(() => {
    if (!native) return;
    const h = () => handler.current && handler.current();
    tg.MainButton.setText(text);
    tg.MainButton.onClick(h);
    tg.MainButton.show();
    return () => { tg.MainButton.offClick(h); tg.MainButton.hide(); tg.MainButton.hideProgress(); };
  }, [native, text]);

  useEffect(() => {
    if (!native) return;
    if (disabled) tg.MainButton.disable(); else tg.MainButton.enable();
    if (loading) tg.MainButton.showProgress(); else tg.MainButton.hideProgress();
  }, [native, disabled, loading]);

  if (native) return null;
  return <div className={'bar' + (lifted ? ' lifted' : '')}><button onClick={onClick} disabled={disabled || loading}>{loading ? '…' : text}</button></div>;
}
