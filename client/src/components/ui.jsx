import { Component, createRef, useEffect, useLayoutEffect, useRef } from 'react';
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

export class SwipeTabs extends Component {
  root = createRef();
  stage = createRef();
  pane = createRef();
  start = null;

  // Almashishdan oldin joriy tarkibning nusxasi olinadi: u chiqib ketayotganda ko'rinib turadi
  getSnapshotBeforeUpdate(prev) {
    if (prev.value === this.props.value || !this.pane.current) return null;
    const clone = this.pane.current.cloneNode(true);
    clone.setAttribute('aria-hidden', 'true');
    return clone;
  }

  componentDidUpdate(prev, _s, clone) {
    const { ids, value } = this.props;
    const from = ids.indexOf(prev.value), to = ids.indexOf(value);
    if (!clone || from < 0 || to < 0 || from === to) return;
    const stage = this.stage.current, pane = this.pane.current;
    if (!stage || !pane || !pane.animate || (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    const dir = to > from ? 1 : -1;
    const opts = { duration: 280, easing: 'cubic-bezier(.3,.7,.2,1)' };
    Object.assign(clone.style, { position: 'absolute', top: 0, left: 0, width: '100%', pointerEvents: 'none' });
    stage.appendChild(clone);
    // Avval birinchi oyna yopiladi, ketidan ikkinchisi ochiladi
    const out = clone.animate([{ transform: 'none', opacity: 1 }, { transform: `translateX(${-dir * 100}%)`, opacity: 0.3 }], { ...opts, duration: 240, fill: 'forwards' });
    out.onfinish = out.oncancel = () => clone.remove();
    pane.animate([{ transform: `translateX(${dir * 100}%)`, opacity: 0.3 }, { transform: 'none', opacity: 1 }], { ...opts, delay: 60, fill: 'backwards' });
  }

  onStart = e => {
    const t = e.touches[0];
    this.start = this.props.disabled || e.touches.length > 1 || t.clientX < 20 || e.target.closest(NO_SWIPE) || scrollsSideways(e.target, this.root.current)
      ? null : { x: t.clientX, y: t.clientY };
  };

  onEnd = e => {
    const s0 = this.start; this.start = null;
    if (!s0) return;
    const { ids, value, onChange } = this.props;
    const t = e.changedTouches[0];
    const dx = t.clientX - s0.x, dy = t.clientY - s0.y;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    const next = ids[ids.indexOf(value) + (dx < 0 ? 1 : -1)];
    if (next === undefined) return;
    e.stopPropagation();
    haptic.tap();
    onChange(next);
  };

  render() {
    return (
      <div ref={this.root} className="swipe" onTouchStart={this.onStart} onTouchEnd={this.onEnd} onTouchCancel={() => { this.start = null; }}>
        {this.props.header}
        <div ref={this.stage} className="swipe-stage">
          <div ref={this.pane}>{this.props.children}</div>
        </div>
      </div>
    );
  }
}

// «Suyuq» ko'rsatkich: faol tugma ostidagi shakl keyingisiga cho'zilib, so'ng yig'ilib o'tadi
function useLiquid(active) {
  const root = useRef(null);
  const last = useRef(null);
  useLayoutEffect(() => {
    const el = root.current;
    const ind = el && el.querySelector(':scope > .liquid');
    const btn = el && el.querySelector(':scope > button.on');
    if (!ind || !btn) return undefined;
    const place = animate => {
      const r = el.getBoundingClientRect(), b = btn.getBoundingClientRect();
      const to = { x: b.left - r.left, y: b.top - r.top, w: b.width, h: b.height };
      Object.assign(ind.style, { left: to.x + 'px', top: to.y + 'px', width: to.w + 'px', height: to.h + 'px', opacity: 1 });
      const from = last.current;
      if (animate && from && from.x !== to.x && ind.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const left = Math.min(from.x, to.x), right = Math.max(from.x + from.w, to.x + to.w);
        ind.animate([
          { left: from.x + 'px', width: from.w + 'px', transform: 'scaleY(1)' },
          { left: left + 'px', width: right - left + 'px', transform: 'scaleY(.86)', offset: 0.45 },
          { left: to.x + 'px', width: to.w + 'px', transform: 'scaleY(1)' }
        ], { duration: 460, easing: 'cubic-bezier(.3,.85,.3,1)' });
      }
      last.current = to;
    };
    place(true);
    const onResize = () => place(false);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [active]);
  return root;
}

export function Segmented({ options, value, onChange }) {
  const root = useLiquid(value);
  return (
    <div className="seg" ref={root}>
      <i className="liquid" />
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
  groups: <><circle cx="9" cy="8" r="3.2" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><path d="M16 5.2a3.2 3.2 0 010 5.6M18 14.3c1.8.8 3 2.6 3 4.7" /></>,
  payments: <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></>,
  stats: <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />,
  challenges: <><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0V4z" /><path d="M17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3" /></>,
  settings: <><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></>
};

export function TabBar({ tabs, tab, onChange }) {
  const root = useLiquid(tab);
  return (
    <nav className="tabbar" ref={root}>
      <i className="liquid" />
      {tabs.map(([id, label]) => (
        <button key={id} className={tab === id ? 'on' : ''} onClick={() => onChange(id)} aria-label={label} aria-current={tab === id ? 'page' : undefined}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{ICONS[id]}</svg>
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
