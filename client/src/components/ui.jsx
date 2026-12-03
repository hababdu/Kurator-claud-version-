import { useEffect, useRef } from 'react';
import { tg, inTelegram } from '../tg.js';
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

export const Spinner = () => <div className="spinner" />;
export const Empty = ({ title, children }) => <div className="empty"><b>{title}</b>{children}</div>;

// Asosiy tugma: Telegramda — pastdagi native MainButton, brauzerda — oddiy pastki tugma
export function MainAction({ text, onClick, loading, disabled }) {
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
  return <div className="bar"><button onClick={onClick} disabled={disabled || loading}>{loading ? '…' : text}</button></div>;
}
