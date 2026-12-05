/**
 * Savings goals (public.savings_goals): create, edit, delete, add or
 * withdraw progress, with progress bars and completion percentages.
 */
import { initApp, renderPageError } from './layout.js';
import {
  fetchGoals, createGoal, updateGoal, adjustGoal, deleteGoal, createTransaction, onChange,
} from './data.js';
import {
  $, escapeHtml, refreshIcons, emptyState, formatMoney, formatDate, openModal, confirmDialog, toast,
  setButtonLoading, setFieldError, clearFormErrors, parseAmount, getCurrency, CATEGORIES, dateKey,
} from './utils.js';

let goals = [];
const COLORS = ['#10b981', '#3b82f6', '#0f2a5c', '#8b5cf6', '#ec4899', '#f59e0b', '#ef4444', '#06b6d4'];
const TEMPLATES = [
  ['Wedding Fund', 'heart'], ['New Phone', 'smartphone'], ['Emergency Fund', 'shield'],
  ['Travel', 'plane'], ['Car', 'car'], ['House', 'home'],
];

function goalIcon(name) {
  const n = name.toLowerCase();
  if (/wedding|marri/.test(n)) return 'heart';
  if (/phone|mobile|iphone/.test(n)) return 'smartphone';
  if (/emergenc|rainy/.test(n)) return 'shield';
  if (/travel|trip|holiday|vacation|umrah|hajj/.test(n)) return 'plane';
  if (/car|vehicle|bike|motor/.test(n)) return 'car';
  if (/house|home|flat|apartment|rent/.test(n)) return 'home';
  if (/school|educat|study|college|university/.test(n)) return 'graduation-cap';
  if (/laptop|computer|pc/.test(n)) return 'laptop';
  if (/invest/.test(n)) return 'trending-up';
  return 'target';
}

function savingCategoryFor(name) {
  const n = name.toLowerCase();
  if (/wedding/.test(n)) return 'Wedding Fund';
  if (/emergenc/.test(n)) return 'Emergency Fund';
  if (/travel|trip|holiday|vacation/.test(n)) return 'Travel Fund';
  if (/invest/.test(n)) return 'Investment Savings';
  return 'Personal Savings';
}

function goalStats(g) {
  const pct = g.target_amount ? (g.current_amount / g.target_amount) * 100 : 0;
  const remaining = Math.max(0, g.target_amount - g.current_amount);
  let daysLeft = null;
  let perMonth = null;
  if (g.target_date) {
    const end = new Date(`${g.target_date}T23:59:59`);
    daysLeft = Math.ceil((end - new Date()) / 864e5);
    const monthsLeft = Math.max(1, daysLeft / 30.44);
    perMonth = daysLeft > 0 ? remaining / monthsLeft : null;
  }
  return { pct, remaining, daysLeft, perMonth, done: g.current_amount >= g.target_amount };
}

/* ---------- Rendering ---------- */
function renderSummary() {
  const saved = goals.reduce((s, g) => s + g.current_amount, 0);
  const target = goals.reduce((s, g) => s + g.target_amount, 0);
  const done = goals.filter((g) => g.current_amount >= g.target_amount).length;
  const pct = target ? (saved / target) * 100 : 0;
  $('#goal-summary').innerHTML = `
    <div class="card stat-card stat-saving"><div class="stat-top"><span class="stat-label">Saved toward goals</span><span class="stat-icon"><i data-lucide="piggy-bank"></i></span></div>
      <div class="stat-value">${escapeHtml(formatMoney(saved))}</div><div class="stat-sub">of ${escapeHtml(formatMoney(target))} across ${goals.length} goal${goals.length === 1 ? '' : 's'}</div></div>
    <div class="card stat-card stat-income"><div class="stat-top"><span class="stat-label">Overall progress</span><span class="stat-icon"><i data-lucide="gauge"></i></span></div>
      <div class="stat-value">${pct.toFixed(0)}%</div><div class="progress progress-sm"><div class="progress-bar" style="width:${Math.min(100, pct)}%"></div></div></div>
    <div class="card stat-card stat-expense"><div class="stat-top"><span class="stat-label">Still to save</span><span class="stat-icon"><i data-lucide="flag"></i></span></div>
      <div class="stat-value">${escapeHtml(formatMoney(Math.max(0, target - saved)))}</div><div class="stat-sub">${done} of ${goals.length} goal${goals.length === 1 ? '' : 's'} completed</div></div>`;
}

function renderGoals() {
  const box = $('#goals');
  if (!goals.length) {
    box.innerHTML = `<div class="card">${emptyState({
      icon: 'piggy-bank', title: 'No savings goals yet',
      text: 'Create a goal like a Wedding Fund, a new phone or an emergency fund and track your progress.',
      action: '<button type="button" class="btn btn-accent" data-new-goal><i data-lucide="plus"></i>Create your first goal</button>',
    })}</div>`;
    refreshIcons();
    return;
  }
  box.innerHTML = `<div class="goals-grid">${goals.map((g) => {
    const s = goalStats(g);
    let when = 'No target date';
    if (g.target_date) {
      when = s.done ? `Target ${formatDate(g.target_date)}`
        : s.daysLeft < 0 ? `<span class="danger-text">Overdue by ${-s.daysLeft} day${s.daysLeft === -1 ? '' : 's'}</span>`
          : `${s.daysLeft} day${s.daysLeft === 1 ? '' : 's'} left · ${formatDate(g.target_date)}`;
    }
    return `<article class="card goal-card" style="--goal-color:${escapeHtml(g.color)}" data-goal-id="${escapeHtml(g.id)}">
      ${s.done ? '<span class="badge badge-saving goal-done"><i data-lucide="party-popper"></i>Completed</span>' : ''}
      <div class="goal-top">
        <span class="goal-icon"><i data-lucide="${goalIcon(g.name)}"></i></span>
        <div class="goal-title"><h3>${escapeHtml(g.name)}</h3>${g.description ? `<p>${escapeHtml(g.description)}</p>` : ''}</div>
      </div>
      <div>
        <div class="goal-amounts"><strong>${escapeHtml(formatMoney(g.current_amount))}</strong><span>of ${escapeHtml(formatMoney(g.target_amount))}</span></div>
        <div class="progress progress-lg" style="margin-top:.6rem" role="progressbar" aria-valuenow="${Math.min(100, s.pct).toFixed(0)}" aria-valuemin="0" aria-valuemax="100" aria-label="${escapeHtml(g.name)} progress">
          <div class="progress-bar" style="width:${Math.min(100, s.pct).toFixed(1)}%"></div></div>
      </div>
      <div class="goal-meta"><span><strong style="color:var(--text)">${s.pct.toFixed(0)}%</strong> complete</span><span>${s.done ? 'Goal reached 🎉' : `${escapeHtml(formatMoney(s.remaining))} to go`}</span></div>
      <div class="goal-meta"><span><i data-lucide="calendar" style="width:14px;height:14px;vertical-align:-2px"></i> ${when}</span>${s.perMonth && !s.done ? `<span>${escapeHtml(formatMoney(s.perMonth))}/month needed</span>` : ''}</div>
      <div class="goal-actions">
        <button type="button" class="btn btn-accent btn-sm" data-act="progress"><i data-lucide="plus-circle"></i>Update progress</button>
        <button type="button" class="icon-btn sm" data-act="edit" aria-label="Edit goal"><i data-lucide="pencil"></i></button>
        <button type="button" class="icon-btn sm danger" data-act="delete" aria-label="Delete goal"><i data-lucide="trash-2"></i></button>
      </div>
    </article>`;
  }).join('')}</div>`;
  refreshIcons();
}

function render() {
  renderSummary();
  renderGoals();
  refreshIcons();
}

/* ---------- Goal form ---------- */
function openGoalModal(goal = null) {
  const editing = Boolean(goal);
  const color = goal?.color || COLORS[goals.length % COLORS.length];
  const modal = openModal({
    title: editing ? 'Edit savings goal' : 'New savings goal',
    icon: 'target',
    body: `<form id="goal-form" class="stack-form" novalidate>
      ${editing ? '' : `<div class="field"><span class="label">Quick start</span><div class="quick-amounts">${TEMPLATES.map(([n, i]) => `<button type="button" class="btn btn-ghost btn-sm" data-template="${n}"><i data-lucide="${i}"></i>${n}</button>`).join('')}</div></div>`}
      <div class="field"><label for="g-name">Goal name</label><input id="g-name" name="name" type="text" maxlength="80" required value="${escapeHtml(goal?.name || '')}" placeholder="e.g. Wedding Fund"></div>
      <div class="form-grid">
        <div class="field"><label for="g-target">Target amount (${escapeHtml(getCurrency())})</label><input id="g-target" name="target_amount" type="text" inputmode="decimal" required value="${goal ? goal.target_amount.toFixed(2) : ''}" placeholder="0.00"></div>
        <div class="field"><label for="g-current">Already saved (${escapeHtml(getCurrency())})</label><input id="g-current" name="current_amount" type="text" inputmode="decimal" value="${goal ? goal.current_amount.toFixed(2) : '0.00'}"></div>
      </div>
      <div class="field"><label for="g-date">Target date <span class="optional">(optional)</span></label><input id="g-date" name="target_date" type="date" value="${escapeHtml(goal?.target_date || '')}" min="${editing ? '' : dateKey()}"></div>
      <div class="field"><label for="g-desc">Description <span class="optional">(optional)</span></label><textarea id="g-desc" name="description" rows="2" maxlength="500" placeholder="What are you saving for?">${escapeHtml(goal?.description || '')}</textarea></div>
      <div class="field"><span class="label">Colour</span><div class="color-swatches">${COLORS.map((c) => `<label><input type="radio" name="color" value="${c}" ${c === color ? 'checked' : ''}><span style="background:${c}" title="${c}"></span></label>`).join('')}</div></div>
    </form>`,
    footer: `<button type="button" class="btn btn-ghost" data-act="cancel">Cancel</button>
      <button type="submit" form="goal-form" class="btn btn-accent"><i data-lucide="check"></i>${editing ? 'Save goal' : 'Create goal'}</button>`,
  });
  const form = $('#goal-form', modal.el);
  modal.el.querySelector('[data-act=cancel]').addEventListener('click', () => modal.close());
  modal.el.querySelectorAll('[data-template]').forEach((b) => b.addEventListener('click', () => {
    form.name.value = b.dataset.template;
    form.target_amount.focus();
  }));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormErrors(form);
    const input = {
      name: form.name.value, target_amount: form.target_amount.value, current_amount: form.current_amount.value || '0',
      target_date: form.target_date.value, description: form.description.value,
      color: form.querySelector('[name=color]:checked')?.value,
    };
    const btn = modal.el.querySelector('[type=submit]');
    setButtonLoading(btn, true, 'Saving…');
    try {
      if (editing) await updateGoal(goal.id, input); else await createGoal(input);
      toast(editing ? 'Goal updated.' : 'Goal created. Good luck!');
      modal.close();
    } catch (err) {
      setButtonLoading(btn, false);
      if (err.fieldErrors) Object.entries(err.fieldErrors).forEach(([k, m]) => form[k] && setFieldError(form[k], m));
      else toast(err.message, 'error');
    }
  });
}

/* ---------- Progress update ---------- */
function openProgressModal(goal) {
  const s = goalStats(goal);
  const quick = [100, 500, 1000, 5000];
  const modal = openModal({
    title: `Update “${goal.name}”`,
    icon: 'piggy-bank',
    size: 'sm',
    body: `<form id="progress-form" class="stack-form" novalidate>
      <div class="segmented" style="grid-template-columns:1fr 1fr" role="radiogroup" aria-label="Action">
        <label class="seg seg-saving"><input type="radio" name="mode" value="add" checked><span><i data-lucide="plus"></i>Add money</span></label>
        <label class="seg seg-expense"><input type="radio" name="mode" value="withdraw"><span><i data-lucide="minus"></i>Withdraw</span></label>
      </div>
      <p class="muted" style="margin:0;font-size:.88rem">Saved so far: <strong style="color:var(--text)">${escapeHtml(formatMoney(goal.current_amount))}</strong> of ${escapeHtml(formatMoney(goal.target_amount))} (${s.pct.toFixed(0)}%).</p>
      <div class="field"><label for="p-amount">Amount</label>
        <div class="amount-input"><span class="amount-prefix">${escapeHtml(getCurrency())}</span><input id="p-amount" name="amount" type="text" inputmode="decimal" placeholder="0.00" required></div>
      </div>
      <div class="quick-amounts">${quick.map((q) => `<button type="button" class="btn btn-ghost btn-sm" data-quick="${q}">+${q.toLocaleString()}</button>`).join('')}
        ${s.remaining > 0 ? `<button type="button" class="btn btn-ghost btn-sm" data-quick="${s.remaining.toFixed(2)}">Remaining</button>` : ''}</div>
      <label class="checkbox" id="p-record-wrap"><input type="checkbox" name="record" id="p-record">
        <span>Also record this as a <strong>saving transaction</strong> (counts in your dashboard totals)</span></label>
      <div class="field" id="p-cat-wrap" hidden><label for="p-cat">Saving category</label>
        <select id="p-cat" name="category">${CATEGORIES.saving.map((c) => `<option ${c === savingCategoryFor(goal.name) ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}</select></div>
    </form>`,
    footer: `<button type="button" class="btn btn-ghost" data-act="cancel">Cancel</button>
      <button type="submit" form="progress-form" class="btn btn-accent"><i data-lucide="check"></i>Save</button>`,
  });
  const form = $('#progress-form', modal.el);
  modal.el.querySelector('[data-act=cancel]').addEventListener('click', () => modal.close());
  modal.el.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => {
    const v = parseAmount(form.amount.value || '0', { allowZero: true }).value || 0;
    form.amount.value = b.textContent === 'Remaining' ? b.dataset.quick : (v + Number(b.dataset.quick)).toFixed(2);
  }));
  form.addEventListener('change', () => {
    const add = form.querySelector('[name=mode]:checked').value === 'add';
    $('#p-record-wrap', modal.el).hidden = !add;
    $('#p-cat-wrap', modal.el).hidden = !(add && form.record.checked);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormErrors(form);
    const mode = form.querySelector('[name=mode]:checked').value;
    const amt = parseAmount(form.amount.value);
    if (amt.error) { setFieldError(form.amount, amt.error); return; }
    if (mode === 'withdraw' && amt.value > goal.current_amount) { setFieldError(form.amount, 'You cannot withdraw more than is saved.'); return; }
    const btn = modal.el.querySelector('[type=submit]');
    setButtonLoading(btn, true, 'Saving…');
    try {
      const updated = await adjustGoal(goal, mode === 'add' ? amt.value : -amt.value);
      if (mode === 'add' && form.record.checked) {
        try {
          await createTransaction({
            kind: 'saving', category: form.category.value, amount: String(amt.value),
            note: `Savings goal: ${goal.name}`.slice(0, 500), occurredAt: new Date(),
          });
        } catch (txErr) {
          toast(`Goal updated, but the saving transaction was not recorded: ${txErr.message}`, 'warning', 7000);
        }
      }
      const reached = updated.current_amount >= updated.target_amount && goal.current_amount < goal.target_amount;
      toast(reached ? `🎉 Congratulations! You reached “${goal.name}”.` : mode === 'add' ? `Added ${formatMoney(amt.value)} to ${goal.name}.` : `Withdrew ${formatMoney(amt.value)} from ${goal.name}.`);
      modal.close();
    } catch (err) {
      setButtonLoading(btn, false);
      toast(err.message, 'error');
    }
  });
}

/* ---------- Boot ---------- */
async function load() {
  try {
    goals = await fetchGoals();
    render();
  } catch (err) {
    $('#goal-summary').innerHTML = '';
    renderPageError($('#goals'), err.message, load);
  }
}

async function main() {
  await initApp('savings');
  await load();
  $('#new-goal').addEventListener('click', () => openGoalModal());
  $('#goals').addEventListener('click', async (e) => {
    if (e.target.closest('[data-new-goal]')) { openGoalModal(); return; }
    const btn = e.target.closest('[data-act]');
    const card = e.target.closest('[data-goal-id]');
    if (!btn || !card) return;
    const goal = goals.find((g) => g.id === card.dataset.goalId);
    if (!goal) return;
    if (btn.dataset.act === 'progress') openProgressModal(goal);
    if (btn.dataset.act === 'edit') openGoalModal(goal);
    if (btn.dataset.act === 'delete') {
      const ok = await confirmDialog({ title: 'Delete goal?', message: `“${goal.name}” and its progress will be permanently deleted. Transactions are not affected.`, confirmText: 'Delete goal', danger: true });
      if (!ok) return;
      try { await deleteGoal(goal.id); toast('Goal deleted.'); } catch (err) { toast(err.message, 'error'); }
    }
  });
  onChange('goals', load);
  onChange('settings', render);
}

main();
