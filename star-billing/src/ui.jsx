// Small UI kit: navigation stack, sheets, toasts, fields.
import { useEffect, useRef, useState } from 'preact/hooks';

// ---------- navigation ----------
const nav = { stack: [{ name: 'home' }], tab: 'home', sheets: [], subs: new Set() };
const navEmit = () => nav.subs.forEach((f) => f());
export function useNav() {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set((n) => n + 1); nav.subs.add(f); return () => nav.subs.delete(f); }, []);
  return nav;
}
export const go = (name, params = {}) => { nav.stack = [...nav.stack, { name, params }]; navEmit(); window.scrollTo(0, 0); };
export const replace = (name, params = {}) => { nav.stack = [...nav.stack.slice(0, -1), { name, params }]; navEmit(); window.scrollTo(0, 0); };
export const tab = (name) => { nav.tab = name; nav.stack = [{ name }]; navEmit(); window.scrollTo(0, 0); };
/** Returns false when there is nowhere to go back to. */
export function back() {
  if (nav.sheets.length) { const s = nav.sheets[nav.sheets.length - 1]; s.close(); return true; }
  if (nav.stack.length > 1) { nav.stack = nav.stack.slice(0, -1); navEmit(); return true; }
  if (nav.tab !== 'home') { tab('home'); return true; }
  return false;
}

// ---------- toast ----------
let toastSet;
export function Toasts() {
  const [t, set] = useState(null);
  toastSet = set;
  if (!t) return null;
  return <div class={'toast ' + (t.kind || '')} role="status">{t.msg}</div>;
}
let toastTimer;
export const toast = (msg, kind) => { toastSet?.({ msg, kind }); clearTimeout(toastTimer); toastTimer = setTimeout(() => toastSet?.(null), kind === 'err' ? 4500 : 2600); };

// ---------- busy overlay ----------
let busySet;
export function Busy() {
  const [b, set] = useState(null);
  busySet = set;
  if (!b) return null;
  return <div class="busy"><div class="busy-card"><div class="spinner" /><div>{b}</div></div></div>;
}
export const busy = (msg) => busySet?.(msg || null);

// ---------- bottom sheet ----------
export function Sheet({ title, onClose, children, footer }) {
  const ref = useRef({ close: onClose });
  ref.current.close = onClose;
  useEffect(() => {
    const entry = { close: () => ref.current.close() };
    nav.sheets.push(entry);
    document.body.classList.add('noscroll');
    return () => { nav.sheets = nav.sheets.filter((s) => s !== entry); if (!nav.sheets.length) document.body.classList.remove('noscroll'); };
  }, []);
  return (
    <div class="sheet-wrap" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="sheet" role="dialog" aria-label={title}>
        <div class="sheet-head">
          <h2>{title}</h2>
          <button class="icon-btn" onClick={onClose} aria-label="Close"><Icon n="x" /></button>
        </div>
        <div class="sheet-body">{children}</div>
        {footer && <div class="sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}

// ---------- confirm ----------
let confirmSet;
export function ConfirmHost() {
  const [c, set] = useState(null);
  confirmSet = set;
  if (!c) return null;
  const done = (v) => { set(null); c.resolve(v); };
  return (
    <Sheet title={c.title} onClose={() => done(false)} footer={
      <div class="row gap">
        <button class="btn ghost grow" onClick={() => done(false)}>Cancel</button>
        <button class={'btn grow ' + (c.danger ? 'danger' : 'primary')} onClick={() => done(true)}>{c.ok}</button>
      </div>
    }>
      <p class="confirm-msg">{c.msg}</p>
    </Sheet>
  );
}
export const confirm = (title, msg, ok = 'OK', danger = false) => new Promise((resolve) => confirmSet({ title, msg, ok, danger, resolve }));

// ---------- fields ----------
export function Field({ label, hint, children, class: cls }) {
  return (
    <label class={'field ' + (cls || '')}>
      <span class="field-label">{label}</span>
      {children}
      {hint && <span class="field-hint">{hint}</span>}
    </label>
  );
}
export function Input({ value, onInput, type = 'text', ...rest }) {
  return <input class="input" type={type} value={value ?? ''} onInput={(e) => onInput(e.currentTarget.value)} {...rest} />;
}
export function NumInput({ value, onInput, ...rest }) {
  return <input class="input num" type="text" inputMode="decimal" value={value ?? ''} onFocus={(e) => e.currentTarget.select()}
    onInput={(e) => onInput(e.currentTarget.value.replace(/[^0-9.]/g, ''))} {...rest} />;
}
export function Toggle({ checked, onChange, label, hint }) {
  return (
    <label class="toggle-row">
      <span><span class="toggle-label">{label}</span>{hint && <span class="field-hint">{hint}</span>}</span>
      <input type="checkbox" class="switch" checked={checked} onChange={(e) => onChange(e.currentTarget.checked)} />
    </label>
  );
}
export function Seg({ value, options, onChange }) {
  return (
    <div class="seg" role="tablist">
      {options.map(([v, l]) => (
        <button role="tab" aria-selected={value === v} class={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>
      ))}
    </div>
  );
}

// ---------- icons (inline, stroke) ----------
const P = {
  home: 'M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z',
  bills: 'M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4',
  users: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  box: 'M21 8 12 3 3 8v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
  more: 'M4 6h16M4 12h16M4 18h16',
  plus: 'M12 5v14M5 12h14',
  x: 'M6 6l12 12M18 6 6 18',
  back: 'M15 18l-6-6 6-6',
  share: 'M4 12v8h16v-8M12 3v13M7 8l5-5 5 5',
  save: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14',
  rupee: 'M6 4h12M6 9h12M6 4c7 0 7 9 0 9h-0l8 8',
  copy: 'M8 8h12v12H8zM4 16V4h12',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM21 21l-5-5',
  check: 'M5 12l5 5L20 7',
  phone: 'M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2',
  chat: 'M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.3A8 8 0 1 1 21 12z',
  file: 'M14 3H6v18h12V7zM14 3v4h4',
  chev: 'M9 6l6 6-6 6',
  restore: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  ledger: 'M4 4h16v16H4zM4 9h16M9 9v11',
  wa: 'M3 21l1.7-4.9A8.5 8.5 0 1 1 8 19.6zM9 8.5c0 3.5 3 6.5 6.5 6.5l1-1.6-2-1-1 1c-1.3-.6-2.3-1.6-2.9-2.9l1-1-1-2z',
};
export const Icon = ({ n, s = 22 }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d={P[n]} />
  </svg>
);

export function TopBar({ title, sub, onBack = true, right }) {
  return (
    <header class="topbar">
      {onBack ? <button class="icon-btn" onClick={() => back()} aria-label="Back"><Icon n="back" /></button> : <span class="topbar-pad" />}
      <div class="topbar-title"><h1>{title}</h1>{sub && <div class="topbar-sub">{sub}</div>}</div>
      <div class="topbar-right">{right}</div>
    </header>
  );
}
