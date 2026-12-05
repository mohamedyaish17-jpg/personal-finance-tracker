/**
 * Data layer: every read/write to Supabase goes through here.
 *
 * - transactions  (existing table — columns: id, user_id, category, amount,
 *                  note, kind, occurred_at, month, created_at)
 * - user_settings (additional_schema.sql)
 * - savings_goals (additional_schema.sql)
 * - budgets       (additional_schema.sql)
 *
 * user_id is ALWAYS taken from the authenticated Supabase session, never
 * from form input. RLS policies in the database are the security boundary.
 */
import { supabase } from './supabase.js';
import { getAuthUserId, describeError } from './auth.js';
import {
  CATEGORIES, KINDS, parseAmount, monthKey, round2, setCurrency, getCurrency,
} from './utils.js';
import { DEFAULT_CURRENCY } from './config.js';

const TX_COLUMNS = 'id, user_id, category, amount, note, kind, occurred_at, month, created_at';
const PAGE_SIZE = 1000;

class DataError extends Error {
  constructor(error, fallback) {
    super(describeError(error, fallback));
    this.cause = error;
    this.code = error?.code;
  }
}

function check({ data, error }, fallback) {
  if (error) throw new DataError(error, fallback);
  return data;
}

/* ------------------------------------------------------------------ */
/* Change notifications (instant UI updates, across tabs too)          */
/* ------------------------------------------------------------------ */

const channel = 'BroadcastChannel' in window ? new BroadcastChannel('pft-sync') : null;

/** Notify the current page (and other open tabs) that data changed. */
export function emitChange(type, detail = {}) {
  document.dispatchEvent(new CustomEvent(`pft:${type}`, { detail }));
  channel?.postMessage({ type, detail });
}

/** Subscribe to data changes. type: 'transactions' | 'goals' | 'budgets' | 'settings'. */
export function onChange(type, handler) {
  const local = (e) => handler(e.detail || {});
  document.addEventListener(`pft:${type}`, local);
  const remote = (e) => { if (e.data?.type === type) handler({ ...(e.data.detail || {}), remote: true }); };
  channel?.addEventListener('message', remote);
  return () => {
    document.removeEventListener(`pft:${type}`, local);
    channel?.removeEventListener('message', remote);
  };
}

/* ------------------------------------------------------------------ */
/* Transactions                                                        */
/* ------------------------------------------------------------------ */

const store = { transactions: null, loading: null };

/** Fetch all of the user's transactions (newest first), paging through results. */
export async function fetchTransactions({ force = false } = {}) {
  if (store.transactions && !force) return store.transactions;
  if (store.loading && !force) return store.loading;
  store.loading = (async () => {
    const all = [];
    for (let from = 0; ; from += PAGE_SIZE) {
      const rows = check(
        await supabase.from('transactions').select(TX_COLUMNS)
          .order('occurred_at', { ascending: false })
          .order('created_at', { ascending: false })
          .range(from, from + PAGE_SIZE - 1),
        'Could not load transactions.'
      );
      all.push(...rows.map(normaliseTx));
      if (rows.length < PAGE_SIZE) break;
    }
    store.transactions = all;
    return all;
  })();
  try {
    return await store.loading;
  } finally {
    store.loading = null;
  }
}

export const getCachedTransactions = () => store.transactions || [];

function normaliseTx(row) {
  return {
    ...row,
    amount: Math.abs(Number(row.amount) || 0),
    kind: String(row.kind || '').toLowerCase(),
    category: row.category || 'Other',
    note: row.note || '',
    occurred_at: row.occurred_at || row.created_at,
  };
}

function sortTx(list) {
  list.sort((a, b) => new Date(b.occurred_at) - new Date(a.occurred_at)
    || new Date(b.created_at) - new Date(a.created_at));
}

/**
 * Validate transaction input from a form.
 * @returns {{values?: object, errors?: Record<string,string>}}
 */
export function validateTransaction(input) {
  const errors = {};
  const kind = String(input.kind || '').toLowerCase();
  if (!KINDS.includes(kind)) errors.kind = 'Choose a transaction type.';
  const category = String(input.category || '').trim();
  if (!category) errors.category = 'Choose a category.';
  else if (KINDS.includes(kind) && !CATEGORIES[kind].includes(category) && category !== input.originalCategory) {
    errors.category = 'Choose a valid category for this type.';
  }
  const amt = parseAmount(input.amount);
  if (amt.error) errors.amount = amt.error;
  const note = String(input.note || '').trim();
  if (note.length > 500) errors.note = 'Note must be 500 characters or fewer.';
  const date = input.occurredAt instanceof Date ? input.occurredAt : new Date(input.occurredAt);
  if (!input.occurredAt || Number.isNaN(date.getTime())) errors.occurredAt = 'Choose a valid date and time.';
  else if (date.getFullYear() < 1970 || date.getTime() > Date.now() + 366 * 864e5) errors.occurredAt = 'Date is out of range.';
  if (Object.keys(errors).length) return { errors };
  return {
    values: {
      kind,
      category,
      amount: amt.value,
      note: note || null,
      occurred_at: date.toISOString(),
      month: monthKey(date), // YYYY-MM in the user's local time
    },
  };
}

export async function createTransaction(input) {
  const { values, errors } = validateTransaction(input);
  if (errors) throw Object.assign(new Error(Object.values(errors)[0]), { fieldErrors: errors });
  const userId = await getAuthUserId(); // from the session, never from the form
  const row = { id: crypto.randomUUID(), user_id: userId, ...values, created_at: new Date().toISOString() };
  const saved = normaliseTx(check(
    await supabase.from('transactions').insert(row).select(TX_COLUMNS).single(),
    'Could not save the transaction.'
  ));
  if (store.transactions) { store.transactions.push(saved); sortTx(store.transactions); }
  emitChange('transactions', { action: 'create', id: saved.id });
  return saved;
}

export async function updateTransaction(id, input) {
  const { values, errors } = validateTransaction(input);
  if (errors) throw Object.assign(new Error(Object.values(errors)[0]), { fieldErrors: errors });
  await getAuthUserId(); // make sure the session is still valid
  const saved = normaliseTx(check(
    await supabase.from('transactions').update(values).eq('id', id).select(TX_COLUMNS).single(),
    'Could not update the transaction.'
  ));
  if (store.transactions) {
    const i = store.transactions.findIndex((t) => t.id === id);
    if (i >= 0) store.transactions[i] = saved; else store.transactions.push(saved);
    sortTx(store.transactions);
  }
  emitChange('transactions', { action: 'update', id });
  return saved;
}

export async function deleteTransaction(id) {
  await getAuthUserId();
  const rows = check(
    await supabase.from('transactions').delete().eq('id', id).select('id'),
    'Could not delete the transaction.'
  );
  if (!rows || !rows.length) throw new Error('Transaction not found or already deleted.');
  if (store.transactions) store.transactions = store.transactions.filter((t) => t.id !== id);
  emitChange('transactions', { action: 'delete', id });
}

/* ------------------------------------------------------------------ */
/* User settings / profile                                             */
/* ------------------------------------------------------------------ */

let settingsCache = null;

export async function loadSettings(user) {
  if (settingsCache) return settingsCache;
  const fallbackName = user?.user_metadata?.display_name || user?.email?.split('@')[0] || '';
  const defaults = { display_name: fallbackName, currency: getCurrency() || DEFAULT_CURRENCY, theme: localStorage.getItem('pft-theme') || 'light' };
  const { data, error } = await supabase.from('user_settings')
    .select('id, user_id, display_name, currency, theme, created_at, updated_at').maybeSingle();
  if (error) {
    console.warn('user_settings unavailable:', error.message);
    settingsCache = { ...defaults, missingTable: true };
    return settingsCache;
  }
  if (data) {
    settingsCache = data;
  } else {
    const userId = await getAuthUserId();
    const { data: created, error: insErr } = await supabase.from('user_settings')
      .upsert({ user_id: userId, display_name: defaults.display_name || null, currency: DEFAULT_CURRENCY, theme: defaults.theme === 'dark' || defaults.theme === 'system' ? defaults.theme : 'light' }, { onConflict: 'user_id' })
      .select().single();
    settingsCache = insErr ? { ...defaults } : created;
  }
  if (settingsCache.currency) setCurrency(settingsCache.currency);
  return settingsCache;
}

export async function saveSettings(patch) {
  const userId = await getAuthUserId();
  const clean = {};
  if ('display_name' in patch) {
    const n = String(patch.display_name || '').trim();
    if (n.length > 80) throw new Error('Display name must be 80 characters or fewer.');
    clean.display_name = n || null;
  }
  if ('currency' in patch) {
    if (!/^[A-Z]{3}$/.test(patch.currency)) throw new Error('Invalid currency.');
    clean.currency = patch.currency;
  }
  if ('theme' in patch) {
    if (!['light', 'dark', 'system'].includes(patch.theme)) throw new Error('Invalid theme.');
    clean.theme = patch.theme;
  }
  const data = check(
    await supabase.from('user_settings').upsert({ user_id: userId, ...clean }, { onConflict: 'user_id' }).select().single(),
    'Could not save settings.'
  );
  settingsCache = data;
  if (data.currency) setCurrency(data.currency);
  emitChange('settings', { settings: data });
  return data;
}

/* ------------------------------------------------------------------ */
/* Savings goals                                                       */
/* ------------------------------------------------------------------ */

const GOAL_COLUMNS = 'id, user_id, name, target_amount, current_amount, target_date, description, color, created_at, updated_at';

const normaliseGoal = (g) => ({
  ...g, target_amount: Number(g.target_amount) || 0, current_amount: Number(g.current_amount) || 0,
});

export async function fetchGoals() {
  const rows = check(
    await supabase.from('savings_goals').select(GOAL_COLUMNS).order('created_at', { ascending: true }),
    'Could not load savings goals.'
  );
  return rows.map(normaliseGoal);
}

export function validateGoal(input) {
  const errors = {};
  const name = String(input.name || '').trim();
  if (!name) errors.name = 'Goal name is required.';
  else if (name.length > 80) errors.name = 'Max 80 characters.';
  const target = parseAmount(input.target_amount);
  if (target.error) errors.target_amount = target.error;
  const current = parseAmount(input.current_amount || '0', { allowZero: true });
  if (current.error) errors.current_amount = current.error;
  const description = String(input.description || '').trim();
  if (description.length > 500) errors.description = 'Max 500 characters.';
  let targetDate = input.target_date || null;
  if (targetDate && !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) errors.target_date = 'Invalid date.';
  const color = /^#[0-9a-fA-F]{6}$/.test(input.color || '') ? input.color : '#10b981';
  if (Object.keys(errors).length) return { errors };
  return {
    values: {
      name, target_amount: target.value, current_amount: current.value,
      target_date: targetDate, description: description || null, color,
    },
  };
}

export async function createGoal(input) {
  const { values, errors } = validateGoal(input);
  if (errors) throw Object.assign(new Error(Object.values(errors)[0]), { fieldErrors: errors });
  const userId = await getAuthUserId();
  const g = normaliseGoal(check(
    await supabase.from('savings_goals').insert({ ...values, user_id: userId }).select(GOAL_COLUMNS).single(),
    'Could not create the goal.'
  ));
  emitChange('goals', { action: 'create', id: g.id });
  return g;
}

export async function updateGoal(id, input) {
  const { values, errors } = validateGoal(input);
  if (errors) throw Object.assign(new Error(Object.values(errors)[0]), { fieldErrors: errors });
  await getAuthUserId();
  const g = normaliseGoal(check(
    await supabase.from('savings_goals').update(values).eq('id', id).select(GOAL_COLUMNS).single(),
    'Could not update the goal.'
  ));
  emitChange('goals', { action: 'update', id });
  return g;
}

/** Add (positive) or withdraw (negative) money from a goal. */
export async function adjustGoal(goal, delta) {
  const next = round2(goal.current_amount + delta);
  if (next < 0) throw new Error('You cannot withdraw more than is saved.');
  await getAuthUserId();
  const g = normaliseGoal(check(
    await supabase.from('savings_goals').update({ current_amount: next }).eq('id', goal.id).select(GOAL_COLUMNS).single(),
    'Could not update progress.'
  ));
  emitChange('goals', { action: 'update', id: goal.id });
  return g;
}

export async function deleteGoal(id) {
  await getAuthUserId();
  check(await supabase.from('savings_goals').delete().eq('id', id), 'Could not delete the goal.');
  emitChange('goals', { action: 'delete', id });
}

/* ------------------------------------------------------------------ */
/* Budgets                                                             */
/* ------------------------------------------------------------------ */

export const TOTAL_BUDGET = '__total__';
const BUDGET_COLUMNS = 'id, user_id, month, category, amount, created_at, updated_at';

export async function fetchBudgets(month) {
  let q = supabase.from('budgets').select(BUDGET_COLUMNS).order('category');
  if (month) q = q.eq('month', month);
  const rows = check(await q, 'Could not load budgets.');
  return rows.map((b) => ({ ...b, amount: Number(b.amount) || 0 }));
}

/** Create or replace the budget for (month, category). */
export async function saveBudget({ month, category, amount }) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error('Invalid month.');
  if (category !== TOTAL_BUDGET && !CATEGORIES.expense.includes(category)) throw new Error('Choose a valid category.');
  const amt = parseAmount(amount);
  if (amt.error) throw Object.assign(new Error(amt.error), { fieldErrors: { amount: amt.error } });
  const userId = await getAuthUserId();
  const b = check(
    await supabase.from('budgets')
      .upsert({ user_id: userId, month, category, amount: amt.value }, { onConflict: 'user_id,month,category' })
      .select(BUDGET_COLUMNS).single(),
    'Could not save the budget.'
  );
  emitChange('budgets', { action: 'save', month });
  return { ...b, amount: Number(b.amount) };
}

export async function deleteBudget(id) {
  await getAuthUserId();
  check(await supabase.from('budgets').delete().eq('id', id), 'Could not delete the budget.');
  emitChange('budgets', { action: 'delete' });
}

/** Copy every budget from one month into another (overwriting duplicates). */
export async function copyBudgets(fromMonth, toMonth) {
  const source = await fetchBudgets(fromMonth);
  if (!source.length) throw new Error('No budgets found in the previous month.');
  const userId = await getAuthUserId();
  const rows = source.map((b) => ({ user_id: userId, month: toMonth, category: b.category, amount: b.amount }));
  check(
    await supabase.from('budgets').upsert(rows, { onConflict: 'user_id,month,category' }).select('id'),
    'Could not copy budgets.'
  );
  emitChange('budgets', { action: 'copy', month: toMonth });
  return rows.length;
}
