/**
 * Shared helpers: categories, formatting, dates, DOM utilities,
 * toasts, modals, confirmation dialogs, CSV and validation.
 */
import { DEFAULT_CURRENCY } from './config.js';

/* ------------------------------------------------------------------ */
/* Categories & transaction types                                      */
/* ------------------------------------------------------------------ */

export const CATEGORIES = {
  expense: ['Food', 'Transportation', 'Shopping', 'Bills', 'Rent', 'Entertainment',
    'Health', 'Education', 'Family', 'Personal', 'Other'],
  income: ['Salary', 'Business', 'Freelance', 'Bonus', 'Investment', 'Other'],
  saving: ['Emergency Fund', 'Wedding Fund', 'Travel Fund', 'Personal Savings',
    'Investment Savings', 'Other'],
};

export const KINDS = ['expense', 'income', 'saving'];

export const KIND_META = {
  income: { label: 'Income', icon: 'arrow-down-left', sign: '+' },
  expense: { label: 'Expense', icon: 'arrow-up-right', sign: '−' },
  saving: { label: 'Saving', icon: 'piggy-bank', sign: '' },
};

export const CATEGORY_ICONS = {
  Food: 'utensils', Transportation: 'car', Shopping: 'shopping-bag', Bills: 'receipt',
  Rent: 'home', Entertainment: 'clapperboard', Health: 'heart-pulse', Education: 'graduation-cap',
  Family: 'users', Personal: 'user', Other: 'circle-dot',
  Salary: 'briefcase', Business: 'building-2', Freelance: 'laptop', Bonus: 'gift',
  Investment: 'trending-up',
  'Emergency Fund': 'shield', 'Wedding Fund': 'heart', 'Travel Fund': 'plane',
  'Personal Savings': 'wallet', 'Investment Savings': 'line-chart',
};

export const CHART_PALETTE = ['#2563eb', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4',
  '#ec4899', '#84cc16', '#f97316', '#64748b', '#14b8a6', '#1e3a8a'];

export const KIND_COLORS = { income: '#3b82f6', expense: '#ef4444', saving: '#10b981' };

export const categoryIcon = (c) => CATEGORY_ICONS[c] || 'tag';

/* ------------------------------------------------------------------ */
/* Currency                                                            */
/* ------------------------------------------------------------------ */

export const CURRENCIES = [
  ['MVR', 'Maldivian Rufiyaa'], ['USD', 'US Dollar'], ['EUR', 'Euro'], ['GBP', 'British Pound'],
  ['INR', 'Indian Rupee'], ['LKR', 'Sri Lankan Rupee'], ['AED', 'UAE Dirham'], ['SAR', 'Saudi Riyal'],
  ['QAR', 'Qatari Riyal'], ['MYR', 'Malaysian Ringgit'], ['SGD', 'Singapore Dollar'],
  ['THB', 'Thai Baht'], ['AUD', 'Australian Dollar'], ['CAD', 'Canadian Dollar'],
  ['JPY', 'Japanese Yen'], ['CNY', 'Chinese Yuan'], ['PKR', 'Pakistani Rupee'], ['BDT', 'Bangladeshi Taka'],
];

const CURRENCY_KEY = 'pft-currency';

export function getCurrency() {
  const c = localStorage.getItem(CURRENCY_KEY);
  return c && /^[A-Z]{3}$/.test(c) ? c : DEFAULT_CURRENCY;
}

export function setCurrency(code) {
  if (/^[A-Z]{3}$/.test(code)) localStorage.setItem(CURRENCY_KEY, code);
}

const fmtCache = new Map();
function currencyFormatter(code, compact, display) {
  const key = `${code}|${compact}|${display}`;
  if (!fmtCache.has(key)) {
    let f;
    try {
      f = new Intl.NumberFormat('en-US', {
        style: 'currency', currency: code, currencyDisplay: display,
        notation: compact ? 'compact' : 'standard',
        minimumFractionDigits: compact ? 0 : 2, maximumFractionDigits: compact ? 1 : 2,
      });
    } catch {
      f = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }
    fmtCache.set(key, f);
  }
  return fmtCache.get(key);
}

/**
 * Format a number as money in the user's chosen currency (display only,
 * no conversion). MVR is shown as "MVR 1,234.50".
 */
export function formatMoney(value, { compact = false, code = getCurrency(), display } = {}) {
  const n = Number(value) || 0;
  const disp = display || (code === 'MVR' ? 'code' : 'narrowSymbol');
  let out = currencyFormatter(code, compact, disp).format(n);
  // Intl puts a non-breaking space after codes; keep it readable everywhere.
  out = out.replace(/\u00a0/g, ' ');
  return out;
}

export const formatNumber = (n, d = 0) =>
  (Number(n) || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });

export function formatPercent(n, d = 0) {
  if (!Number.isFinite(n)) return '—';
  return `${n.toFixed(d)}%`;
}

/** Percent change from prev → curr, or null if not meaningful. */
export function percentChange(curr, prev) {
  if (!prev) return curr ? null : 0;
  return ((curr - prev) / Math.abs(prev)) * 100;
}

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

const pad = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM' for a Date in local time. */
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

/** 'YYYY-MM-DD' in local time. */
export const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Value for <input type="datetime-local"> from a Date. */
export const toDateTimeLocal = (d = new Date()) => `${dateKey(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

export function shiftMonth(key, delta) {
  const [y, m] = key.split('-').map(Number);
  return monthKey(new Date(y, m - 1 + delta, 1));
}

export function monthLabel(key, opts = { month: 'long', year: 'numeric' }) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', opts);
}

export const daysInMonth = (key) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m, 0).getDate();
};

export const formatDate = (iso, opts = { day: 'numeric', month: 'short', year: 'numeric' }) =>
  iso ? new Date(iso).toLocaleDateString('en-US', opts) : '—';

export const formatTime = (iso) =>
  iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : '';

export const formatDateTime = (iso) => (iso ? `${formatDate(iso)}, ${formatTime(iso)}` : '—');

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
  'August', 'September', 'October', 'November', 'December'];

/** Month of a transaction: stored month if valid, else derived from occurred_at. */
export function txMonth(tx) {
  if (tx.month && /^\d{4}-\d{2}$/.test(tx.month)) return tx.month;
  return monthKey(new Date(tx.occurred_at || tx.created_at));
}

/* ------------------------------------------------------------------ */
/* Aggregation                                                         */
/* ------------------------------------------------------------------ */

export function totals(list) {
  const t = { income: 0, expense: 0, saving: 0, count: list.length };
  for (const tx of list) if (t[tx.kind] !== undefined) t[tx.kind] += Number(tx.amount) || 0;
  t.balance = t.income - t.expense - t.saving;
  return t;
}

export function sumBy(list, keyFn) {
  const map = new Map();
  for (const tx of list) {
    const k = keyFn(tx);
    map.set(k, (map.get(k) || 0) + (Number(tx.amount) || 0));
  }
  return map;
}

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

/* ------------------------------------------------------------------ */
/* DOM helpers                                                         */
/* ------------------------------------------------------------------ */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export function refreshIcons() {
  if (window.lucide?.createIcons) window.lucide.createIcons({ attrs: { 'stroke-width': 1.9 } });
}

export function debounce(fn, ms = 250) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

/** Put a button into a loading state; returns a function that restores it. */
export function setButtonLoading(btn, loading = true, text = 'Please wait…') {
  if (!btn) return () => {};
  if (loading) {
    btn.dataset.originalHtml = btn.innerHTML;
    btn.disabled = true;
    btn.classList.add('is-loading');
    btn.innerHTML = `<span class="spinner spinner-sm"></span><span>${escapeHtml(text)}</span>`;
  } else {
    btn.disabled = false;
    btn.classList.remove('is-loading');
    if (btn.dataset.originalHtml) btn.innerHTML = btn.dataset.originalHtml;
    refreshIcons();
  }
  return () => setButtonLoading(btn, false);
}

export function emptyState({ icon = 'inbox', title, text = '', action = '' }) {
  return `<div class="empty-state">
    <div class="empty-icon"><i data-lucide="${icon}"></i></div>
    <h3>${escapeHtml(title)}</h3>
    ${text ? `<p>${escapeHtml(text)}</p>` : ''}
    ${action}
  </div>`;
}

export function kindBadge(kind) {
  const m = KIND_META[kind] || { label: kind, icon: 'circle' };
  return `<span class="badge badge-${escapeHtml(kind)}"><i data-lucide="${m.icon}"></i>${escapeHtml(m.label)}</span>`;
}

export function signedAmount(tx) {
  const sign = KIND_META[tx.kind]?.sign ?? '';
  return `<span class="amount amount-${escapeHtml(tx.kind)}">${sign}${escapeHtml(formatMoney(tx.amount))}</span>`;
}

/* ------------------------------------------------------------------ */
/* Toasts                                                              */
/* ------------------------------------------------------------------ */

function toastHost() {
  let host = document.getElementById('toast-host');
  if (!host) {
    host = document.createElement('div');
    host.id = 'toast-host';
    host.className = 'toast-host';
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
  }
  return host;
}

export function toast(message, type = 'success', timeout = 3800) {
  const icons = { success: 'check-circle-2', error: 'alert-circle', info: 'info', warning: 'alert-triangle' };
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');
  el.innerHTML = `<i data-lucide="${icons[type] || 'info'}"></i><span>${escapeHtml(message)}</span>
    <button class="toast-close" aria-label="Dismiss"><i data-lucide="x"></i></button>`;
  toastHost().appendChild(el);
  refreshIcons();
  const remove = () => { el.classList.add('toast-out'); setTimeout(() => el.remove(), 250); };
  el.querySelector('.toast-close').addEventListener('click', remove);
  setTimeout(remove, timeout);
}

/* ------------------------------------------------------------------ */
/* Modals                                                              */
/* ------------------------------------------------------------------ */

let openModals = 0;

/**
 * Open a modal dialog.
 * @returns {{el: HTMLElement, body: HTMLElement, close: Function}}
 */
export function openModal({ title, body = '', footer = '', size = 'md', onClose, icon }) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `
    <div class="modal modal-${size}" role="dialog" aria-modal="true" aria-label="${escapeHtml(title)}">
      <div class="modal-header">
        <h2 class="modal-title">${icon ? `<i data-lucide="${icon}"></i>` : ''}${escapeHtml(title)}</h2>
        <button type="button" class="icon-btn modal-close" aria-label="Close"><i data-lucide="x"></i></button>
      </div>
      <div class="modal-body">${body}</div>
      ${footer ? `<div class="modal-footer">${footer}</div>` : ''}
    </div>`;
  document.body.appendChild(overlay);
  openModals++;
  document.body.classList.add('modal-open');
  refreshIcons();
  const previouslyFocused = document.activeElement;
  requestAnimationFrame(() => overlay.classList.add('is-open'));

  let closed = false;
  const close = (result) => {
    if (closed) return;
    closed = true;
    overlay.classList.remove('is-open');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => {
      overlay.remove();
      openModals = Math.max(0, openModals - 1);
      if (!openModals) document.body.classList.remove('modal-open');
      previouslyFocused?.focus?.();
    }, 200);
    onClose?.(result);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(); });
  overlay.querySelector('.modal-close').addEventListener('click', () => close());

  setTimeout(() => {
    const first = overlay.querySelector('input:not([type=hidden]):not([disabled]), select, textarea');
    (first || overlay.querySelector('.modal-close')).focus({ preventScroll: true });
  }, 60);

  return { el: overlay, body: overlay.querySelector('.modal-body'), close };
}

/** Promise-based confirmation dialog. Resolves true / false. */
export function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'Confirm',
  cancelText = 'Cancel', danger = false } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    const m = openModal({
      title,
      size: 'sm',
      icon: danger ? 'alert-triangle' : 'help-circle',
      body: `<p class="confirm-text">${escapeHtml(message)}</p>`,
      footer: `<button type="button" class="btn btn-ghost" data-act="cancel">${escapeHtml(cancelText)}</button>
               <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-act="ok">${escapeHtml(confirmText)}</button>`,
      onClose: () => { if (!answered) resolve(false); },
    });
    m.el.querySelector('[data-act=cancel]').addEventListener('click', () => { answered = true; resolve(false); m.close(); });
    m.el.querySelector('[data-act=ok]').addEventListener('click', () => { answered = true; resolve(true); m.close(); });
    setTimeout(() => m.el.querySelector('[data-act=ok]').focus(), 80);
  });
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

export const MAX_AMOUNT = 999999999999.99; // numeric(14,2)

/** Parse & validate a money amount. Returns {value} or {error}. */
export function parseAmount(raw, { allowZero = false } = {}) {
  const s = String(raw ?? '').trim().replace(/,/g, '');
  if (!s) return { error: 'Amount is required.' };
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return { error: 'Enter a positive number with up to 2 decimals.' };
  const value = Number(s);
  if (!Number.isFinite(value)) return { error: 'Invalid amount.' };
  if (!allowZero && value <= 0) return { error: 'Amount must be greater than zero.' };
  if (value > MAX_AMOUNT) return { error: 'Amount is too large.' };
  return { value: round2(value) };
}

export const isValidEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e).trim());

export function passwordProblem(pw) {
  if (!pw || pw.length < 8) return 'Password must be at least 8 characters.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'Use at least one letter and one number.';
  return null;
}

/** Show / clear inline field errors inside a form. */
export function setFieldError(input, message) {
  const field = input.closest('.field') || input.parentElement;
  let err = field.querySelector('.field-error');
  if (!message) {
    input.classList.remove('is-invalid');
    input.removeAttribute('aria-invalid');
    err?.remove();
    return;
  }
  input.classList.add('is-invalid');
  input.setAttribute('aria-invalid', 'true');
  input.addEventListener('input', () => setFieldError(input, null), { once: true });
  if (!err) {
    err = document.createElement('div');
    err.className = 'field-error';
    field.appendChild(err);
  }
  err.textContent = message;
}

export function clearFormErrors(form) {
  $$('.is-invalid', form).forEach((i) => setFieldError(i, null));
}

/* ------------------------------------------------------------------ */
/* Files                                                               */
/* ------------------------------------------------------------------ */

const csvCell = (v) => {
  let s = String(v ?? '');
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export const toCSV = (rows) => rows.map((r) => r.map(csvCell).join(',')).join('\r\n');

export function downloadFile(filename, content, mime = 'text/csv;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob(['\ufeff', content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/** Transactions → CSV text. */
export function transactionsToCSV(list) {
  const rows = [['Date', 'Time', 'Type', 'Category', 'Amount', 'Currency', 'Note', 'Month', 'ID']];
  for (const t of list) {
    const d = new Date(t.occurred_at);
    rows.push([dateKey(d), `${pad(d.getHours())}:${pad(d.getMinutes())}`, t.kind, t.category,
      Number(t.amount).toFixed(2), getCurrency(), t.note || '', txMonth(t), t.id]);
  }
  return toCSV(rows);
}

/* ------------------------------------------------------------------ */
/* Month / year picker (used by analytics, reports and budgets)        */
/* ------------------------------------------------------------------ */

/**
 * Wire up a month picker made of #<prefix>-month, #<prefix>-year,
 * #<prefix>-prev and #<prefix>-next.
 * @returns {{get: () => string, set: (key: string) => void, setYears: (min:number, max:number) => void}}
 */
export function setupMonthPicker(prefix, { initial = monthKey(), minYear, maxYear, onChange } = {}) {
  const monthSel = document.getElementById(`${prefix}-month`);
  const yearSel = document.getElementById(`${prefix}-year`);
  const prev = document.getElementById(`${prefix}-prev`);
  const next = document.getElementById(`${prefix}-next`);
  let current = initial;
  let yMin = minYear ?? new Date().getFullYear() - 2;
  let yMax = maxYear ?? new Date().getFullYear();

  monthSel.innerHTML = MONTH_NAMES.map((m, i) => `<option value="${pad(i + 1)}">${m}</option>`).join('');

  const fillYears = () => {
    const y = Number(current.slice(0, 4));
    const lo = Math.min(yMin, y);
    const hi = Math.max(yMax, y);
    let html = '';
    for (let i = hi; i >= lo; i--) html += `<option value="${i}">${i}</option>`;
    yearSel.innerHTML = html;
  };
  const sync = () => {
    fillYears();
    monthSel.value = current.slice(5, 7);
    yearSel.value = current.slice(0, 4);
  };
  const set = (key, fire = true) => {
    if (!/^\d{4}-\d{2}$/.test(key)) return;
    current = key;
    sync();
    if (fire) onChange?.(current);
  };
  monthSel.addEventListener('change', () => set(`${yearSel.value}-${monthSel.value}`));
  yearSel.addEventListener('change', () => set(`${yearSel.value}-${monthSel.value}`));
  prev?.addEventListener('click', () => set(shiftMonth(current, -1)));
  next?.addEventListener('click', () => set(shiftMonth(current, 1)));
  sync();
  return {
    get: () => current,
    set,
    setYears(min, max) { yMin = min; yMax = max; sync(); },
  };
}

/** Range of years present in a list of transactions (always includes this year). */
export function yearRange(list) {
  const now = new Date().getFullYear();
  let min = now;
  let max = now;
  for (const t of list) {
    const y = Number(txMonth(t).slice(0, 4));
    if (y < min) min = y;
    if (y > max) max = y;
  }
  return [min, max];
}
