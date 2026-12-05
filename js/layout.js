/**
 * App shell for every protected page: auth guard, sidebar (desktop),
 * bottom navigation (mobile), top bar, theme handling and the global
 * "Add transaction" action.
 */
import { requireAuth, signOut } from './auth.js';
import { loadSettings, saveSettings, onChange } from './data.js';
import { APP_NAME } from './config.js';
import { escapeHtml, refreshIcons, toast, $ } from './utils.js';
import { openTransactionModal } from './transaction-form.js';

export const NAV = [
  { page: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard', href: 'dashboard.html' },
  { page: 'transactions', label: 'Transactions', icon: 'arrow-left-right', href: 'transactions.html' },
  { page: 'analytics', label: 'Analytics', icon: 'bar-chart-3', href: 'analytics.html' },
  { page: 'reports', label: 'Reports', icon: 'file-text', href: 'reports.html' },
  { page: 'savings', label: 'Savings Goals', icon: 'piggy-bank', href: 'savings.html' },
  { page: 'budgets', label: 'Budgets', icon: 'target', href: 'budgets.html' },
  { page: 'settings', label: 'Settings', icon: 'settings', href: 'settings.html' },
];

/* ------------------------------------------------------------------ */
/* Theme                                                               */
/* ------------------------------------------------------------------ */

const media = window.matchMedia('(prefers-color-scheme: dark)');

export function getThemePref() {
  return localStorage.getItem('pft-theme') || 'light';
}

export function applyTheme(pref) {
  const p = ['light', 'dark', 'system'].includes(pref) ? pref : 'light';
  localStorage.setItem('pft-theme', p);
  const dark = p === 'dark' || (p === 'system' && media.matches);
  const prev = document.documentElement.getAttribute('data-theme');
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0b1220' : '#0f2a5c');
  const icon = $('#theme-toggle');
  if (icon) {
    icon.innerHTML = `<i data-lucide="${dark ? 'sun' : 'moon'}"></i>`;
    icon.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    refreshIcons();
  }
  if (prev !== (dark ? 'dark' : 'light')) document.dispatchEvent(new CustomEvent('pft:theme'));
}

media.addEventListener?.('change', () => { if (getThemePref() === 'system') applyTheme('system'); });

/* ------------------------------------------------------------------ */
/* Shell                                                               */
/* ------------------------------------------------------------------ */

function initials(name) {
  return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0].toUpperCase()).join('') || '?';
}

function renderShell(page, user, settings) {
  const main = document.getElementById('page');
  const name = settings.display_name || user.email;
  const current = NAV.find((n) => n.page === page);

  const navLinks = NAV.map((n) => `
    <a href="${n.href}" class="nav-link ${n.page === page ? 'active' : ''}" ${n.page === page ? 'aria-current="page"' : ''}>
      <i data-lucide="${n.icon}"></i><span>${n.label}</span>
    </a>`).join('');

  const shell = document.createElement('div');
  shell.className = 'app-shell';
  shell.innerHTML = `
    <aside class="sidebar" aria-label="Main navigation">
      <a href="dashboard.html" class="brand"><span class="brand-mark"><i data-lucide="wallet"></i></span><span>${escapeHtml(APP_NAME)}</span></a>
      <button type="button" class="btn btn-primary btn-block sidebar-add" data-add-tx><i data-lucide="plus"></i>Add transaction</button>
      <nav class="nav">${navLinks}</nav>
      <div class="sidebar-footer">
        <a href="settings.html" class="user-chip">
          <span class="avatar">${escapeHtml(initials(name))}</span>
          <span class="user-meta"><strong data-user-name>${escapeHtml(name)}</strong><small>${escapeHtml(user.email)}</small></span>
        </a>
        <button type="button" class="nav-link logout-link" data-logout><i data-lucide="log-out"></i><span>Log out</span></button>
      </div>
    </aside>
    <div class="main">
      <header class="topbar">
        <a href="dashboard.html" class="brand brand-mobile"><span class="brand-mark"><i data-lucide="wallet"></i></span></a>
        <div class="topbar-title">
          <h1>${escapeHtml(current?.label || '')}</h1>
        </div>
        <div class="topbar-actions">
          <button type="button" class="icon-btn" id="theme-toggle" aria-label="Toggle theme"><i data-lucide="moon"></i></button>
          <button type="button" class="btn btn-primary topbar-add" data-add-tx><i data-lucide="plus"></i><span>Add</span></button>
          <a href="settings.html" class="avatar avatar-link" aria-label="Settings" title="${escapeHtml(name)}">${escapeHtml(initials(name))}</a>
        </div>
      </header>
    </div>
    <nav class="bottom-nav" aria-label="Mobile navigation">
      <a href="dashboard.html" class="${page === 'dashboard' ? 'active' : ''}"><i data-lucide="layout-dashboard"></i><span>Home</span></a>
      <a href="transactions.html" class="${page === 'transactions' ? 'active' : ''}"><i data-lucide="arrow-left-right"></i><span>History</span></a>
      <button type="button" class="bottom-add" data-add-tx aria-label="Add transaction"><i data-lucide="plus"></i></button>
      <a href="analytics.html" class="${page === 'analytics' ? 'active' : ''}"><i data-lucide="bar-chart-3"></i><span>Analytics</span></a>
      <button type="button" class="${['reports', 'savings', 'budgets', 'settings'].includes(page) ? 'active' : ''}" id="more-btn" aria-haspopup="true" aria-expanded="false"><i data-lucide="menu"></i><span>More</span></button>
    </nav>
    <div class="sheet-overlay" id="more-sheet" hidden>
      <div class="sheet" role="menu">
        <div class="sheet-handle"></div>
        ${NAV.filter((n) => ['reports', 'savings', 'budgets', 'settings'].includes(n.page)).map((n) => `
          <a href="${n.href}" class="sheet-link ${n.page === page ? 'active' : ''}" role="menuitem"><i data-lucide="${n.icon}"></i>${n.label}</a>`).join('')}
        <button type="button" class="sheet-link danger" data-logout role="menuitem"><i data-lucide="log-out"></i>Log out</button>
      </div>
    </div>`;

  main.parentNode.insertBefore(shell, main);
  shell.querySelector('.main').appendChild(main);
  main.hidden = false;
  document.getElementById('boot')?.remove();

  // Events
  shell.querySelectorAll('[data-add-tx]').forEach((b) => b.addEventListener('click', () => openTransactionModal()));
  shell.querySelectorAll('[data-logout]').forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    await signOut();
  }));
  $('#theme-toggle').addEventListener('click', async () => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    const next = dark ? 'light' : 'dark';
    applyTheme(next);
    if (!settings.missingTable) saveSettings({ theme: next }).catch(() => {});
  });
  const sheet = $('#more-sheet');
  const moreBtn = $('#more-btn');
  const closeSheet = () => { sheet.classList.remove('is-open'); moreBtn.setAttribute('aria-expanded', 'false'); setTimeout(() => { sheet.hidden = true; }, 200); };
  moreBtn.addEventListener('click', () => {
    sheet.hidden = false;
    moreBtn.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => sheet.classList.add('is-open'));
  });
  sheet.addEventListener('click', (e) => { if (e.target === sheet) closeSheet(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) closeSheet(); });

  // Keyboard shortcut: "n" opens a new transaction.
  document.addEventListener('keydown', (e) => {
    if (e.key === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey && !document.body.classList.contains('modal-open')
      && !/input|textarea|select/i.test(document.activeElement?.tagName || '')) {
      e.preventDefault();
      openTransactionModal();
    }
  });
}

/**
 * Boot an authenticated page. Resolves with { user, settings }.
 */
export async function initApp(page) {
  document.documentElement.classList.add('js');
  const user = await requireAuth();
  const settings = await loadSettings(user);
  applyTheme(settings.theme || getThemePref());
  renderShell(page, user, settings);
  applyTheme(settings.theme || getThemePref());
  refreshIcons();
  if (settings.missingTable) {
    toast('Run database/additional_schema.sql in Supabase to enable settings, goals and budgets.', 'warning', 8000);
  }
  onChange('settings', ({ settings: s }) => {
    if (!s) return;
    const n = s.display_name || user.email;
    document.querySelectorAll('[data-user-name]').forEach((el) => { el.textContent = n; });
    document.querySelectorAll('.avatar').forEach((el) => { el.textContent = initials(n); });
  });
  return { user, settings };
}

/** Show a friendly error inside a page container. */
export function renderPageError(container, message, retry) {
  container.innerHTML = `
    <div class="card error-card">
      <div class="empty-icon danger"><i data-lucide="cloud-off"></i></div>
      <h3>Couldn't load your data</h3>
      <p>${escapeHtml(message)}</p>
      <button type="button" class="btn btn-primary" data-retry><i data-lucide="refresh-cw"></i>Try again</button>
    </div>`;
  refreshIcons();
  container.querySelector('[data-retry]').addEventListener('click', retry);
}
