/**
 * Settings: profile (display name, email), currency, theme, password
 * change, data export and logout.
 */
import { initApp, applyTheme, getThemePref } from './layout.js';
import { supabase } from './supabase.js';
import { signOut, pageUrl, describeError, wirePasswordToggles, getCurrentUser } from './auth.js';
import { saveSettings, fetchTransactions } from './data.js';
import {
  $, CURRENCIES, formatMoney, toast, setButtonLoading, setFieldError, clearFormErrors, isValidEmail,
  passwordProblem, confirmDialog, escapeHtml, downloadFile, transactionsToCSV, dateKey, formatDate,
  setCurrency, getCurrency,
} from './utils.js';

let settings;

function initials(name) {
  return (name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((s) => s[0].toUpperCase()).join('') || '?';
}

function renderProfile() {
  const user = getCurrentUser();
  const name = settings.display_name || user.email.split('@')[0];
  $('#s-avatar').textContent = initials(name);
  $('#s-name').textContent = name;
  $('#s-email').textContent = user.email;
  $('#s-since').textContent = user.created_at ? `Member since ${formatDate(user.created_at, { month: 'long', year: 'numeric' })}` : '';
}

function updatePreview(code) {
  $('#currency-preview').textContent = formatMoney(12345.67, { code });
}

async function main() {
  const boot = await initApp('settings');
  settings = boot.settings;
  const user = boot.user;
  wirePasswordToggles();

  /* ---------- Profile ---------- */
  renderProfile();
  const profileForm = $('#profile-form');
  profileForm.display_name.value = settings.display_name || '';
  profileForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormErrors(profileForm);
    const name = profileForm.display_name.value.trim();
    if (!name) { setFieldError(profileForm.display_name, 'Enter a display name.'); return; }
    if (name.length > 80) { setFieldError(profileForm.display_name, 'Max 80 characters.'); return; }
    const btn = profileForm.querySelector('[type=submit]');
    setButtonLoading(btn, true, 'Saving…');
    try {
      settings = await saveSettings({ display_name: name });
      await supabase.auth.updateUser({ data: { display_name: name } });
      renderProfile();
      toast('Profile saved.');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setButtonLoading(btn, false);
    }
  });

  /* ---------- Email ---------- */
  const emailForm = $('#email-form');
  emailForm.email.value = user.email;
  emailForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormErrors(emailForm);
    const email = emailForm.email.value.trim();
    if (!isValidEmail(email)) { setFieldError(emailForm.email, 'Enter a valid email address.'); return; }
    if (email.toLowerCase() === getCurrentUser().email.toLowerCase()) { toast('That is already your email.', 'info'); return; }
    const btn = emailForm.querySelector('[type=submit]');
    setButtonLoading(btn, true, 'Sending…');
    const { error } = await supabase.auth.updateUser({ email }, { emailRedirectTo: pageUrl('settings.html') });
    setButtonLoading(btn, false);
    if (error) toast(describeError(error), 'error');
    else toast(`Confirmation sent. Check ${email} (and possibly your current inbox) to finish the change.`, 'success', 8000);
  });

  /* ---------- Preferences ---------- */
  const prefs = $('#prefs-form');
  const current = settings.currency || getCurrency();
  const codes = CURRENCIES.map(([c]) => c);
  const list = codes.includes(current) ? CURRENCIES : [[current, current], ...CURRENCIES];
  prefs.currency.innerHTML = list.map(([c, n]) => `<option value="${escapeHtml(c)}">${escapeHtml(c)} · ${escapeHtml(n)}</option>`).join('');
  prefs.currency.value = current;
  updatePreview(current);
  const themePref = settings.theme || getThemePref();
  const radio = prefs.querySelector(`[name=theme][value="${themePref}"]`);
  if (radio) radio.checked = true;
  prefs.currency.addEventListener('change', () => updatePreview(prefs.currency.value));
  prefs.querySelectorAll('[name=theme]').forEach((r) => r.addEventListener('change', () => applyTheme(r.value)));
  prefs.addEventListener('submit', async (e) => {
    e.preventDefault();
    const currency = prefs.currency.value;
    const theme = prefs.querySelector('[name=theme]:checked')?.value || 'light';
    const btn = prefs.querySelector('[type=submit]');
    setButtonLoading(btn, true, 'Saving…');
    try {
      if (settings.missingTable) {
        setCurrency(currency);
        applyTheme(theme);
        toast('Saved on this device only. Run additional_schema.sql to sync settings.', 'warning');
      } else {
        settings = await saveSettings({ currency, theme });
        applyTheme(theme);
        toast('Preferences saved.');
      }
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setButtonLoading(btn, false);
    }
  });

  /* ---------- Password ---------- */
  const pw = $('#password-form');
  pw.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormErrors(pw);
    const currentPw = pw.current_password.value;
    const next = pw.new_password.value;
    let ok = true;
    if (!currentPw) { setFieldError(pw.current_password, 'Enter your current password.'); ok = false; }
    const problem = passwordProblem(next);
    if (problem) { setFieldError(pw.new_password, problem); ok = false; }
    else if (next === currentPw) { setFieldError(pw.new_password, 'Choose a password different from the current one.'); ok = false; }
    if (next !== pw.confirm_password.value) { setFieldError(pw.confirm_password, 'Passwords do not match.'); ok = false; }
    if (!ok) return;
    const btn = pw.querySelector('[type=submit]');
    setButtonLoading(btn, true, 'Updating…');
    try {
      // Re-verify the current password before allowing the change.
      const { error: authErr } = await supabase.auth.signInWithPassword({ email: getCurrentUser().email, password: currentPw });
      if (authErr) { setFieldError(pw.current_password, 'Current password is incorrect.'); return; }
      const { error } = await supabase.auth.updateUser({ password: next });
      if (error) { toast(describeError(error), 'error'); return; }
      pw.reset();
      toast('Password updated.');
    } finally {
      setButtonLoading(btn, false);
    }
  });

  /* ---------- Account ---------- */
  $('#export-all').addEventListener('click', async () => {
    const btn = $('#export-all');
    setButtonLoading(btn, true, 'Preparing…');
    try {
      const list = await fetchTransactions({ force: true });
      if (!list.length) { toast('You have no transactions to export.', 'info'); return; }
      downloadFile(`all-transactions-${dateKey()}.csv`, transactionsToCSV(list));
      toast(`Exported ${list.length} transactions.`);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setButtonLoading(btn, false);
    }
  });
  $('#logout-all').addEventListener('click', async () => {
    if (!(await confirmDialog({ title: 'Log out everywhere?', message: 'You will be signed out on all phones, tablets and computers.', confirmText: 'Log out everywhere', danger: true }))) return;
    const { error } = await supabase.auth.signOut({ scope: 'global' });
    if (error) await supabase.auth.signOut({ scope: 'local' });
    window.location.replace('login.html');
  });
  $('#logout').addEventListener('click', async () => {
    if (await confirmDialog({ title: 'Log out?', message: 'You will need to sign in again to see your finances.', confirmText: 'Log out' })) await signOut();
  });
}

main();
