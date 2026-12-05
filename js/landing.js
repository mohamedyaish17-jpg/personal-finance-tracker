/**
 * Landing page: theme toggle and signed-in awareness. If a confirmation
 * link drops the user here with a fresh session, go straight to the app.
 */
import { supabase, isConfigured } from './supabase.js';
import { refreshIcons } from './utils.js';

const hadAuthToken = /access_token=|code=/.test(window.location.hash + window.location.search);

function setThemeIcon() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  const btn = document.getElementById('theme-toggle');
  btn.innerHTML = `<i data-lucide="${dark ? 'sun' : 'moon'}"></i>`;
  btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  refreshIcons();
}

document.getElementById('theme-toggle').addEventListener('click', () => {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  document.documentElement.setAttribute('data-theme', dark ? 'light' : 'dark');
  localStorage.setItem('pft-theme', dark ? 'light' : 'dark');
  setThemeIcon();
});

setThemeIcon();

if (isConfigured) {
  supabase.auth.getSession().then(({ data: { session } }) => {
    if (!session) return;
    if (hadAuthToken) { window.location.replace('dashboard.html'); return; }
    document.querySelectorAll('[data-guest]').forEach((el) => { el.hidden = true; });
    document.querySelectorAll('[data-member]').forEach((el) => { el.hidden = false; });
  });
}
