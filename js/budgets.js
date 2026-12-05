/**
 * Monthly budgets (public.budgets): a total monthly spending budget and
 * per-category budgets, with progress and warnings at 80% and 100%.
 */
import { initApp, renderPageError } from './layout.js';
import {
  fetchTransactions, getCachedTransactions, fetchBudgets, saveBudget, deleteBudget, copyBudgets, onChange, TOTAL_BUDGET,
} from './data.js';
import {
  $, setupMonthPicker, yearRange, monthKey, shiftMonth, monthLabel, txMonth, sumBy, formatMoney, escapeHtml,
  refreshIcons, emptyState, openModal, confirmDialog, toast, setButtonLoading, setFieldError, clearFormErrors,
  CATEGORIES, categoryIcon, getCurrency, daysInMonth,
} from './utils.js';

const WARN_AT = 80;
let picker;
let budgets = [];

const status = (pct) => (pct >= 100 ? 'over' : pct >= WARN_AT ? 'warn' : '');

function monthSpending(key) {
  const list = getCachedTransactions().filter((t) => t.kind === 'expense' && txMonth(t) === key);
  return { total: list.reduce((s, t) => s + t.amount, 0), byCat: sumBy(list, (t) => t.category) };
}

function ring(pct) {
  const r = 70;
  const circ = 2 * Math.PI * r;
  const shown = Math.min(100, pct);
  const color = pct >= 100 ? 'var(--expense)' : pct >= WARN_AT ? 'var(--warning)' : 'var(--saving)';
  return `<div class="budget-ring"><svg viewBox="0 0 180 180" aria-hidden="true">
      <circle class="ring-bg" cx="90" cy="90" r="${r}" fill="none" stroke-width="16"/>
      <circle class="ring-fg" cx="90" cy="90" r="${r}" fill="none" stroke-width="16" stroke-linecap="round" stroke="${color}"
        stroke-dasharray="${circ.toFixed(2)}" stroke-dashoffset="${(circ * (1 - shown / 100)).toFixed(2)}"/></svg>
    <div class="ring-label"><div><strong>${pct.toFixed(0)}%</strong><small>used</small></div></div></div>`;
}

function render() {
  const key = picker.get();
  const spend = monthSpending(key);
  const total = budgets.find((b) => b.category === TOTAL_BUDGET);
  const cats = budgets.filter((b) => b.category !== TOTAL_BUDGET);
  const now = new Date();
  const isCurrent = key === monthKey(now);
  const daysLeft = isCurrent ? daysInMonth(key) - now.getDate() + 1 : 0;

  /* Total budget */
  const totalBox = $('#b-total');
  if (!total) {
    const implied = cats.reduce((s, b) => s + b.amount, 0);
    totalBox.innerHTML = emptyState({
      icon: 'target', title: `No total budget for ${monthLabel(key)}`,
      text: implied ? `Your category budgets add up to ${formatMoney(implied)}. Set an overall limit to track total spending.` : 'Set an overall monthly spending limit to track how much you have left.',
      action: '<button type="button" class="btn btn-primary" data-set-total><i data-lucide="plus"></i>Set monthly budget</button>',
    });
  } else {
    const pct = (spend.total / total.amount) * 100;
    const remaining = total.amount - spend.total;
    totalBox.innerHTML = `<div class="budget-hero">
      <div>
        <div class="card-header" style="margin-bottom:.5rem"><div><h3><i data-lucide="wallet"></i>Total monthly budget</h3><p>${escapeHtml(monthLabel(key))}</p></div>
          <div class="row-actions"><button type="button" class="icon-btn sm" data-edit="${escapeHtml(total.id)}" aria-label="Edit total budget"><i data-lucide="pencil"></i></button>
          <button type="button" class="icon-btn sm danger" data-delete="${escapeHtml(total.id)}" aria-label="Delete total budget"><i data-lucide="trash-2"></i></button></div></div>
        <div class="progress progress-lg"><div class="progress-bar ${status(pct)}" style="width:${Math.min(100, pct).toFixed(1)}%"></div></div>
        <div class="budget-figures">
          <div class="overview-item"><small>Budget</small><strong>${escapeHtml(formatMoney(total.amount))}</strong></div>
          <div class="overview-item"><small>Spent</small><strong class="amount-expense">${escapeHtml(formatMoney(spend.total))}</strong></div>
          <div class="overview-item"><small>${remaining < 0 ? 'Over by' : 'Remaining'}</small><strong class="${remaining < 0 ? 'danger-text' : 'success-text'}">${escapeHtml(formatMoney(Math.abs(remaining)))}</strong></div>
        </div>
        ${isCurrent && remaining > 0 ? `<p class="muted" style="margin:.9rem 0 0;font-size:.88rem">You can spend about <strong style="color:var(--text)">${escapeHtml(formatMoney(remaining / daysLeft))}</strong> per day for the remaining ${daysLeft} day${daysLeft === 1 ? '' : 's'}.</p>` : ''}
      </div>
      ${ring(pct)}
    </div>`;
  }

  /* Category budgets */
  const listBox = $('#b-list');
  if (!cats.length) {
    listBox.innerHTML = emptyState({ icon: 'layers', title: 'No category budgets', text: 'Limit spending on Food, Shopping, Entertainment or any other category.', action: '<button type="button" class="btn btn-ghost" data-add-budget><i data-lucide="plus"></i>Add category budget</button>' });
  } else {
    const rows = cats.map((b) => {
      const spent = spend.byCat.get(b.category) || 0;
      return { b, spent, pct: (spent / b.amount) * 100 };
    }).sort((a, z) => z.pct - a.pct);
    listBox.innerHTML = `<div class="budget-list">${rows.map(({ b, spent, pct }) => {
      const st = status(pct);
      const left = b.amount - spent;
      return `<div class="budget-item ${st}">
        <span class="cat-icon cat-expense"><i data-lucide="${categoryIcon(b.category)}"></i></span>
        <div class="info">
          <div class="row"><strong>${escapeHtml(b.category)} ${st === 'over' ? '<span class="badge badge-expense">Over budget</span>' : st === 'warn' ? '<span class="badge badge-warning">Almost there</span>' : ''}</strong>
            <span>${escapeHtml(formatMoney(spent))} / ${escapeHtml(formatMoney(b.amount))}</span></div>
          <div class="progress progress-sm"><div class="progress-bar ${st}" style="width:${Math.min(100, pct).toFixed(1)}%"></div></div>
          <div class="row"><span>${pct.toFixed(0)}% used</span><span class="${left < 0 ? 'danger-text' : ''}">${left < 0 ? `${escapeHtml(formatMoney(-left))} over` : `${escapeHtml(formatMoney(left))} left`}</span></div>
        </div>
        <div class="actions">
          <a class="icon-btn sm" href="transactions.html?type=expense&category=${encodeURIComponent(b.category)}&from=${key}-01&to=${key}-${String(daysInMonth(key)).padStart(2, '0')}" aria-label="View ${escapeHtml(b.category)} transactions"><i data-lucide="list"></i></a>
          <button type="button" class="icon-btn sm" data-edit="${escapeHtml(b.id)}" aria-label="Edit budget"><i data-lucide="pencil"></i></button>
          <button type="button" class="icon-btn sm danger" data-delete="${escapeHtml(b.id)}" aria-label="Delete budget"><i data-lucide="trash-2"></i></button>
        </div>
      </div>`;
    }).join('')}</div>`;
  }

  /* Unbudgeted spending */
  const budgeted = new Set(cats.map((b) => b.category));
  const unb = [...spend.byCat.entries()].filter(([c]) => !budgeted.has(c)).sort((a, z) => z[1] - a[1]);
  $('#b-unbudgeted').innerHTML = unb.length
    ? `<div class="tx-list">${unb.map(([c, v]) => `<div class="tx-item" style="cursor:default">
        <span class="cat-icon cat-expense"><i data-lucide="${categoryIcon(c)}"></i></span>
        <div class="tx-main"><strong>${escapeHtml(c)}</strong><small>No budget set</small></div>
        <div class="tx-side"><span class="amount amount-expense">${escapeHtml(formatMoney(v))}</span>
        ${CATEGORIES.expense.includes(c) ? `<button type="button" class="link-btn" style="font-size:.8rem" data-quick-budget="${escapeHtml(c)}">Set budget</button>` : ''}</div></div>`).join('')}</div>`
    : emptyState({ icon: 'check-circle-2', title: 'All spending is budgeted', text: 'Every category you spent on this month has a limit.' });

  /* Alerts */
  const alerts = [];
  if (total) {
    const pct = (spend.total / total.amount) * 100;
    if (pct >= 100) alerts.push(['danger', `Total spending is <strong>${pct.toFixed(0)}%</strong> of your monthly budget.`]);
    else if (pct >= WARN_AT) alerts.push(['warn', `Total spending has reached <strong>${pct.toFixed(0)}%</strong> of your monthly budget.`]);
  }
  for (const b of cats) {
    const pct = ((spend.byCat.get(b.category) || 0) / b.amount) * 100;
    if (pct >= 100) alerts.push(['danger', `<strong>${escapeHtml(b.category)}</strong> is over budget (${pct.toFixed(0)}%).`]);
    else if (pct >= WARN_AT) alerts.push(['warn', `<strong>${escapeHtml(b.category)}</strong> is at ${pct.toFixed(0)}% of its budget.`]);
  }
  const over = alerts.some(([t]) => t === 'danger');
  $('#b-alerts').innerHTML = alerts.length
    ? `<div class="alert-banner ${over ? 'danger' : 'warn'}" role="alert"><i data-lucide="${over ? 'alert-octagon' : 'alert-triangle'}"></i>
        <div><strong>${over ? 'Budget exceeded' : 'Approaching your limits'}</strong><ul>${alerts.map(([, m]) => `<li>${m}</li>`).join('')}</ul></div></div>`
    : budgets.length ? `<div class="alert-banner ok"><i data-lucide="check-circle-2"></i><div>You're within all your budgets for ${escapeHtml(monthLabel(key))}. Nice work!</div></div>` : '';
  refreshIcons();
}

function openBudgetModal({ budget = null, category = '' } = {}) {
  const key = picker.get();
  const spend = monthSpending(key);
  const prevSpend = monthSpending(shiftMonth(key, -1));
  const selected = budget?.category || category || TOTAL_BUDGET;
  const options = [[TOTAL_BUDGET, 'Total monthly budget'], ...CATEGORIES.expense.map((c) => [c, c])];
  const hint = (c) => {
    const now = c === TOTAL_BUDGET ? spend.total : spend.byCat.get(c) || 0;
    const prev = c === TOTAL_BUDGET ? prevSpend.total : prevSpend.byCat.get(c) || 0;
    return `Spent in ${monthLabel(key, { month: 'short' })}: <strong>${escapeHtml(formatMoney(now))}</strong> · last month: ${escapeHtml(formatMoney(prev))}`;
  };
  const modal = openModal({
    title: budget ? 'Edit budget' : 'Set budget',
    icon: 'target',
    size: 'sm',
    body: `<form id="budget-form" class="stack-form" novalidate>
      <p class="muted" style="margin:0;font-size:.88rem">Budget for <strong style="color:var(--text)">${escapeHtml(monthLabel(key))}</strong></p>
      <div class="field"><label for="bf-cat">Applies to</label>
        <select id="bf-cat" name="category" ${budget ? 'disabled' : ''}>${options.map(([v, l]) => `<option value="${escapeHtml(v)}" ${v === selected ? 'selected' : ''}>${escapeHtml(l)}</option>`).join('')}</select></div>
      <div class="field"><label for="bf-amount">Limit</label>
        <div class="amount-input"><span class="amount-prefix">${escapeHtml(getCurrency())}</span><input id="bf-amount" name="amount" type="text" inputmode="decimal" placeholder="0.00" value="${budget ? budget.amount.toFixed(2) : ''}" required></div>
        <div class="field-hint" style="text-align:left" id="bf-hint">${hint(selected)}</div></div>
      ${budget ? '' : '<p class="muted" style="margin:0;font-size:.8rem">If a budget already exists for this category and month, it will be replaced.</p>'}
    </form>`,
    footer: `<button type="button" class="btn btn-ghost" data-act="cancel">Cancel</button>
      <button type="submit" form="budget-form" class="btn btn-primary"><i data-lucide="check"></i>Save budget</button>`,
  });
  const form = $('#budget-form', modal.el);
  modal.el.querySelector('[data-act=cancel]').addEventListener('click', () => modal.close());
  form.category.addEventListener('change', () => { $('#bf-hint', modal.el).innerHTML = hint(form.category.value); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormErrors(form);
    const btn = modal.el.querySelector('[type=submit]');
    setButtonLoading(btn, true, 'Saving…');
    try {
      await saveBudget({ month: key, category: budget?.category || form.category.value, amount: form.amount.value });
      toast('Budget saved.');
      modal.close();
    } catch (err) {
      setButtonLoading(btn, false);
      if (err.fieldErrors?.amount) setFieldError(form.amount, err.fieldErrors.amount);
      else toast(err.message, 'error');
    }
  });
}

async function loadBudgets() {
  try {
    budgets = await fetchBudgets(picker.get());
    render();
  } catch (err) {
    renderPageError($('#b-total'), err.message, loadBudgets);
  }
}

async function main() {
  await initApp('budgets');
  const params = new URLSearchParams(window.location.search);
  const initial = /^\d{4}-\d{2}$/.test(params.get('month') || '') ? params.get('month') : monthKey();
  picker = setupMonthPicker('b', {
    initial, maxYear: new Date().getFullYear() + 1,
    onChange: (k) => { history.replaceState(null, '', `?month=${k}`); loadBudgets(); },
  });
  try {
    await fetchTransactions({ force: true });
  } catch (err) {
    renderPageError($('#b-total'), err.message, () => window.location.reload());
    return;
  }
  const [minY, maxY] = yearRange(getCachedTransactions());
  picker.setYears(minY, Math.max(maxY, new Date().getFullYear() + 1));
  await loadBudgets();

  $('#b-add').addEventListener('click', () => openBudgetModal());
  document.getElementById('page').addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('[data-set-total]')) openBudgetModal({ category: TOTAL_BUDGET });
    else if (t.closest('[data-add-budget]')) openBudgetModal({ category: CATEGORIES.expense[0] });
    else if (t.closest('[data-quick-budget]')) openBudgetModal({ category: t.closest('[data-quick-budget]').dataset.quickBudget });
    else if (t.closest('[data-edit]')) {
      const b = budgets.find((x) => x.id === t.closest('[data-edit]').dataset.edit);
      if (b) openBudgetModal({ budget: b });
    } else if (t.closest('[data-delete]')) {
      const b = budgets.find((x) => x.id === t.closest('[data-delete]').dataset.delete);
      if (!b) return;
      const name = b.category === TOTAL_BUDGET ? 'total monthly budget' : `${b.category} budget`;
      if (!(await confirmDialog({ title: 'Delete budget?', message: `Remove the ${name} for ${monthLabel(picker.get())}?`, confirmText: 'Delete', danger: true }))) return;
      try { await deleteBudget(b.id); toast('Budget deleted.'); } catch (err) { toast(err.message, 'error'); }
    }
  });
  $('#b-copy').addEventListener('click', async () => {
    const to = picker.get();
    const from = shiftMonth(to, -1);
    if (budgets.length && !(await confirmDialog({ title: 'Copy budgets?', message: `Copy all budgets from ${monthLabel(from)} into ${monthLabel(to)}? Matching categories will be overwritten.`, confirmText: 'Copy' }))) return;
    const btn = $('#b-copy');
    setButtonLoading(btn, true, 'Copying…');
    try {
      const n = await copyBudgets(from, to);
      toast(`Copied ${n} budget${n === 1 ? '' : 's'} from ${monthLabel(from)}.`);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setButtonLoading(btn, false);
    }
  });

  onChange('budgets', loadBudgets);
  onChange('transactions', async ({ remote }) => {
    if (remote) await fetchTransactions({ force: true });
    render();
  });
  onChange('settings', render);
}

main();
