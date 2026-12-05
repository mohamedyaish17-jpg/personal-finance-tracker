/**
 * Authentication: route protection, session handling and the logic for
 * the login, register, forgot-password and reset-password pages.
 *
 * Authorization is enforced by Supabase Row Level Security on the server.
 * The checks here only decide what to show; they are never the security
 * boundary.
 */
import { supabase, isConfigured, hasServiceRoleKey } from './supabase.js';
import { APP_NAME } from './config.js';
import {
  $, toast, escapeHtml, refreshIcons, setButtonLoading, isValidEmail, passwordProblem,
  setFieldError, clearFormErrors,
} from './utils.js';

const APP_PAGES = ['dashboard', 'transactions', 'analytics', 'reports', 'savings', 'budgets', 'settings'];

/** Only allow redirects to our own pages (prevents open redirects). */
function safeNext(raw) {
  const name = String(raw || '').replace(/\.html$/, '');
  return /^[a-z-]+$/.test(name) && APP_PAGES.includes(name) ? `${name}.html` : 'dashboard.html';
}

/** Absolute URL of a page that sits next to the current one. */
export function pageUrl(page) {
  return new URL(page, window.location.href).href.split('#')[0].split('?')[0];
}

/* ------------------------------------------------------------------ */
/* Setup notice (config.js not filled in)                              */
/* ------------------------------------------------------------------ */

export function renderSetupNotice() {
  const problem = hasServiceRoleKey
    ? `<p class="setup-danger"><strong>Security warning:</strong> the key in <code>js/config.js</code> is a
       <em>service role / secret</em> key. Remove it immediately and rotate it in Supabase. Use the
       <em>anon / publishable</em> key instead.</p>`
    : '';
  document.body.innerHTML = `
    <div class="setup-screen">
      <div class="setup-card card">
        <div class="brand brand-lg"><span class="brand-mark"><i data-lucide="wallet"></i></span>${escapeHtml(APP_NAME)}</div>
        <h1>Connect your Supabase project</h1>
        ${problem}
        <ol>
          <li>Open <strong>Supabase Dashboard → Project Settings → API</strong>.</li>
          <li>Copy the <strong>Project URL</strong> and the <strong>anon / publishable</strong> key.</li>
          <li>Paste them into <code>js/config.js</code> (<code>SUPABASE_URL</code> and <code>SUPABASE_ANON_KEY</code>).</li>
          <li>Run <code>database/additional_schema.sql</code> in the Supabase SQL editor.</li>
          <li>Reload this page.</li>
        </ol>
        <p class="muted">See README.md for the full setup guide.</p>
      </div>
    </div>`;
  refreshIcons();
}

/* ------------------------------------------------------------------ */
/* Session helpers                                                     */
/* ------------------------------------------------------------------ */

let currentUser = null;
export const getCurrentUser = () => currentUser;

function goToLogin(reason) {
  const page = document.body?.dataset.page || window.location.pathname.split('/').pop();
  const params = new URLSearchParams({ next: safeNext(page) });
  if (reason) params.set('reason', reason);
  window.location.replace(`login.html?${params}`);
}

/**
 * Protect an app page. Resolves with the verified user, or redirects
 * to the login page and never resolves.
 */
export async function requireAuth() {
  if (!isConfigured || hasServiceRoleKey) {
    renderSetupNotice();
    return new Promise(() => {});
  }
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    goToLogin();
    return new Promise(() => {});
  }
  // Verify the token with the Auth server (catches revoked/expired sessions).
  const { data, error } = await supabase.auth.getUser();
  if (error || !data?.user) {
    const offline = error && (error.name === 'AuthRetryableFetchError' || error.status === 0 || !navigator.onLine);
    if (offline && session.user) {
      currentUser = session.user;
      toast('You appear to be offline. Showing your last session.', 'warning');
    } else {
      await supabase.auth.signOut({ scope: 'local' });
      goToLogin('expired');
      return new Promise(() => {});
    }
  } else {
    currentUser = data.user;
  }

  supabase.auth.onAuthStateChange((event, newSession) => {
    if (event === 'SIGNED_OUT' || (!newSession && event !== 'INITIAL_SESSION')) {
      goToLogin(event === 'SIGNED_OUT' ? '' : 'expired');
    } else if (newSession?.user) {
      currentUser = newSession.user;
    }
  });
  return currentUser;
}

/** Returns the authenticated user id straight from the Supabase session. */
export async function getAuthUserId() {
  const { data: { session } } = await supabase.auth.getSession();
  const id = session?.user?.id;
  if (!id) {
    goToLogin('expired');
    throw new Error('Your session has expired. Please sign in again.');
  }
  return id;
}

export async function signOut() {
  try {
    await supabase.auth.signOut();
  } catch (e) {
    await supabase.auth.signOut({ scope: 'local' });
  }
  window.location.replace('login.html');
}

/**
 * Turn a Supabase error into a friendly message; handles expired sessions.
 */
export function describeError(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback;
  const msg = String(error.message || error.error_description || '');
  const code = String(error.code || '');
  if (error.status === 401 || code === 'PGRST301' || code === 'PGRST303' || /jwt (expired|malformed)|invalid jwt/i.test(msg)) {
    setTimeout(() => goToLogin('expired'), 1200);
    return 'Your session has expired. Redirecting to sign in…';
  }
  if (code === '42P01' || code === 'PGRST205' || /could not find the table|relation .* does not exist/i.test(msg)) {
    return 'A database table is missing. Run database/additional_schema.sql in Supabase.';
  }
  if (code === '42501' || /row-level security/i.test(msg)) return 'Permission denied by database security rules.';
  if (code === '23505') return 'That entry already exists.';
  if (code === '23514') return 'The database rejected a value that is out of range.';
  if (/failed to fetch|network/i.test(msg)) return 'Network error. Check your connection and try again.';
  return msg || fallback;
}

/* ------------------------------------------------------------------ */
/* Auth pages                                                          */
/* ------------------------------------------------------------------ */

function showFormAlert(form, message, type = 'error') {
  let box = form.querySelector('.form-alert');
  if (!message) { box?.remove(); return; }
  if (!box) {
    box = document.createElement('div');
    form.prepend(box);
  }
  box.className = `form-alert form-alert-${type}`;
  box.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const icon = type === 'error' ? 'alert-circle' : type === 'success' ? 'check-circle-2' : 'info';
  box.innerHTML = `<i data-lucide="${icon}"></i><div>${message}</div>`;
  refreshIcons();
}

export function wirePasswordToggles() {
  document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.togglePassword);
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.innerHTML = `<i data-lucide="${show ? 'eye-off' : 'eye'}"></i>`;
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      refreshIcons();
    });
  });
}

function wireStrengthMeter(input, meter) {
  if (!input || !meter) return;
  input.addEventListener('input', () => {
    const v = input.value;
    let score = 0;
    if (v.length >= 8) score++;
    if (v.length >= 12) score++;
    if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score++;
    if (/\d/.test(v)) score++;
    if (/[^A-Za-z0-9]/.test(v)) score++;
    const level = Math.min(4, score);
    meter.dataset.level = v ? String(level) : '0';
    meter.querySelector('.strength-label').textContent =
      v ? ['Very weak', 'Weak', 'Fair', 'Good', 'Strong'][level] : '';
  });
}

async function redirectIfSignedIn(next) {
  const { data: { session } } = await supabase.auth.getSession();
  if (session) {
    const { data, error } = await supabase.auth.getUser();
    if (!error && data?.user) window.location.replace(next);
  }
}

async function initLogin() {
  const params = new URLSearchParams(window.location.search);
  const next = safeNext(params.get('next'));
  await redirectIfSignedIn(next);
  const form = $('#login-form');
  if (params.get('reason') === 'expired') showFormAlert(form, 'Your session expired. Please sign in again.', 'info');
  if (params.get('reset') === '1') showFormAlert(form, 'Password updated. Sign in with your new password.', 'success');
  if (params.get('confirmed') === '1') showFormAlert(form, 'Email confirmed. You can sign in now.', 'success');

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormErrors(form);
    showFormAlert(form, null);
    const email = form.email.value.trim();
    const password = form.password.value;
    let ok = true;
    if (!isValidEmail(email)) { setFieldError(form.email, 'Enter a valid email address.'); ok = false; }
    if (!password) { setFieldError(form.password, 'Enter your password.'); ok = false; }
    if (!ok) return;
    const btn = form.querySelector('[type=submit]');
    setButtonLoading(btn, true, 'Signing in…');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      setButtonLoading(btn, false);
      if (/email not confirmed/i.test(error.message)) {
        showFormAlert(form, `Please confirm your email first. <button type="button" class="link-btn" id="resend-confirm">Resend confirmation email</button>`);
        $('#resend-confirm').addEventListener('click', async () => {
          const { error: rErr } = await supabase.auth.resend({
            type: 'signup', email, options: { emailRedirectTo: pageUrl('login.html') + '?confirmed=1' },
          });
          toast(rErr ? describeError(rErr) : 'Confirmation email sent.', rErr ? 'error' : 'success');
        });
      } else if (/invalid login credentials/i.test(error.message)) {
        showFormAlert(form, 'Incorrect email or password.');
      } else {
        showFormAlert(form, escapeHtml(describeError(error)));
      }
      return;
    }
    window.location.replace(next);
  });
}

async function initRegister() {
  await redirectIfSignedIn('dashboard.html');
  const form = $('#register-form');
  wireStrengthMeter(form.password, $('#strength'));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormErrors(form);
    showFormAlert(form, null);
    const name = form.display_name.value.trim();
    const email = form.email.value.trim();
    const password = form.password.value;
    const confirm = form.confirm.value;
    let ok = true;
    if (!name || name.length > 80) { setFieldError(form.display_name, 'Enter your name (max 80 characters).'); ok = false; }
    if (!isValidEmail(email)) { setFieldError(form.email, 'Enter a valid email address.'); ok = false; }
    const pwErr = passwordProblem(password);
    if (pwErr) { setFieldError(form.password, pwErr); ok = false; }
    if (password !== confirm) { setFieldError(form.confirm, 'Passwords do not match.'); ok = false; }
    if (!ok) return;
    const btn = form.querySelector('[type=submit]');
    setButtonLoading(btn, true, 'Creating account…');
    const { data, error } = await supabase.auth.signUp({
      email, password,
      options: { data: { display_name: name }, emailRedirectTo: pageUrl('login.html') + '?confirmed=1' },
    });
    setButtonLoading(btn, false);
    if (error) { showFormAlert(form, escapeHtml(describeError(error))); return; }
    if (data.session) {
      window.location.replace('dashboard.html');
      return;
    }
    // Supabase returns a user with no identities when the email is already registered.
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      showFormAlert(form, 'An account with this email already exists. <a href="login.html">Sign in</a> or reset your password.');
      return;
    }
    form.reset();
    showFormAlert(form, `Account created! We sent a confirmation link to <strong>${escapeHtml(email)}</strong>. Open it, then sign in.`, 'success');
  });
}

async function initForgot() {
  const form = $('#forgot-form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormErrors(form);
    showFormAlert(form, null);
    const email = form.email.value.trim();
    if (!isValidEmail(email)) { setFieldError(form.email, 'Enter a valid email address.'); return; }
    const btn = form.querySelector('[type=submit]');
    setButtonLoading(btn, true, 'Sending…');
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: pageUrl('reset-password.html') });
    setButtonLoading(btn, false);
    if (error) { showFormAlert(form, escapeHtml(describeError(error))); return; }
    showFormAlert(form, `If an account exists for <strong>${escapeHtml(email)}</strong>, a reset link is on its way. Check your inbox (and spam).`, 'success');
  });
}

async function initReset() {
  const form = $('#reset-form');
  const status = $('#reset-status');
  const enable = () => { form.hidden = false; status.hidden = true; };

  // The recovery link signs the user in temporarily (token in the URL hash
  // or ?code=…); supabase-js picks it up and fires PASSWORD_RECOVERY.
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'PASSWORD_RECOVERY' || (session && event === 'SIGNED_IN')) enable();
  });
  const hashError = new URLSearchParams(window.location.hash.slice(1)).get('error_description')
    || new URLSearchParams(window.location.search).get('error_description');
  if (hashError) {
    status.innerHTML = `<div class="form-alert form-alert-error"><i data-lucide="alert-circle"></i><div>${escapeHtml(hashError)}. <a href="forgot-password.html">Request a new link</a>.</div></div>`;
    refreshIcons();
    return;
  }
  const { data: { session } } = await supabase.auth.getSession();
  if (session) enable();
  else {
    setTimeout(async () => {
      const { data: { session: s } } = await supabase.auth.getSession();
      if (s) enable();
      else {
        status.innerHTML = `<div class="form-alert form-alert-info"><i data-lucide="info"></i><div>This page only works from the link in your password-reset email. <a href="forgot-password.html">Request a reset link</a>.</div></div>`;
        refreshIcons();
      }
    }, 1500);
  }
  wireStrengthMeter(form.password, $('#strength'));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormErrors(form);
    showFormAlert(form, null);
    const pw = form.password.value;
    const pwErr = passwordProblem(pw);
    if (pwErr) { setFieldError(form.password, pwErr); return; }
    if (pw !== form.confirm.value) { setFieldError(form.confirm, 'Passwords do not match.'); return; }
    const btn = form.querySelector('[type=submit]');
    setButtonLoading(btn, true, 'Updating…');
    const { error } = await supabase.auth.updateUser({ password: pw });
    if (error) { setButtonLoading(btn, false); showFormAlert(form, escapeHtml(describeError(error))); return; }
    await supabase.auth.signOut();
    window.location.replace('login.html?reset=1');
  });
}

/* Auto-initialise when loaded by an auth page. */
const AUTH_PAGES = { login: initLogin, register: initRegister, forgot: initForgot, reset: initReset };
const page = document.body?.dataset.page;
if (AUTH_PAGES[page]) {
  document.documentElement.classList.add('js');
  if (!isConfigured || hasServiceRoleKey) renderSetupNotice();
  else {
    wirePasswordToggles();
    refreshIcons();
    AUTH_PAGES[page]().catch((err) => {
      console.error(err);
      toast(describeError(err), 'error');
    });
  }
}
