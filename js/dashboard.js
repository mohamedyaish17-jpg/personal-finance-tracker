/**
 * Dashboard: totals, current vs previous month, charts, recent
 * transactions, spending summary and category breakdown.
 * Re-renders instantly whenever transactions change.
 */
import { initApp, renderPageError } from './layout.js';
import { fetchTransactions, getCachedTransactions, fetchGoals, fetchBudgets, onChange, TOTAL_BUDGET } from './data.js';
import {
  $, totals, txMonth, monthKey, shiftMonth, monthLabel, formatMoney, percentChange, escapeHtml,
  refreshIcons, emptyState, categoryIcon, formatDate, formatTime, signedAmount, sumBy, CHART_PALETTE,
  daysInMonth, formatPercent,
} from './utils.js';
import { renderChart, moneyAxis, categoryAxis, moneyTooltip, doughnutTooltip, chartColors, gradient } from './charts.js';
import { bindTransactionActions } from './transaction-form.js';

let goals = [];
let budgets = [];
let user;
let settings;

function trendChip(curr, prev, { higherIsGood = true } = {}) {
  const pct = percentChange(curr, prev);
  if (pct === null) return '<span class="trend trend-flat">New</span>';
  if (Math.abs(pct) < 0.5) return '<span class="trend trend-flat"><i data-lucide="minus"></i>0%</span>';
  const up = pct > 0;
  const good = up === higherIsGood;
  return `<span class="trend ${good ? 'trend-good' : 'trend-bad'}"><i data-lucide="${up ? 'trending-up' : 'trending-down'}"></i>${Math.abs(pct).toFixed(0)}%</span>`;
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

function renderStats(all, thisM, lastM) {
  const t = totals(all);
  const cur = totals(thisM);
  const prev = totals(lastM);
  $('#stat-balance .stat-value').textContent = formatMoney(t.balance);
  $('#stat-balance .stat-sub').innerHTML = `${trendChip(cur.balance, prev.balance)}<span>This month: ${escapeHtml(formatMoney(cur.balance))}</span>`;
  $('#stat-income .stat-value').textContent = formatMoney(t.income);
  $('#stat-income .stat-sub').innerHTML = `${trendChip(cur.income, prev.income)}<span>${escapeHtml(formatMoney(cur.income))} this month</span>`;
  $('#stat-expense .stat-value').textContent = formatMoney(t.expense);
  $('#stat-expense .stat-sub').innerHTML = `${trendChip(cur.expense, prev.expense, { higherIsGood: false })}<span>${escapeHtml(formatMoney(cur.expense))} this month</span>`;
  $('#stat-saving .stat-value').textContent = formatMoney(t.saving);
  $('#stat-saving .stat-sub').innerHTML = `${trendChip(cur.saving, prev.saving)}<span>${escapeHtml(formatMoney(cur.saving))} this month</span>`;
  document.querySelectorAll('.stat-value').forEach((el) => el.classList.remove('skeleton'));
}

function renderOverview(thisM, lastM) {
  const cur = totals(thisM);
  const prev = totals(lastM);
  const item = (label, c, p, cls, opts) => `
    <div class="overview-item">
      <small>${label}</small>
      <strong class="${cls}">${escapeHtml(formatMoney(c))}</strong>
      <div class="prev">${trendChip(c, p, opts)}<span>vs ${escapeHtml(formatMoney(p))}</span></div>
    </div>`;
  $('#overview').innerHTML =
    item('Income', cur.income, prev.income, 'amount-income') +
    item('Expenses', cur.expense, prev.expense, 'amount-expense', { higherIsGood: false }) +
    item('Savings', cur.saving, prev.saving, 'amount-saving') +
    item('Net balance', cur.balance, prev.balance, '');
  $('#overview-label').textContent = `${monthLabel(monthKey())} compared with ${monthLabel(shiftMonth(monthKey(), -1))}`;
}

function renderSummary(thisM) {
  const now = new Date();
  const key = monthKey(now);
  const t = totals(thisM);
  const days = daysInMonth(key);
  const elapsed = now.getDate();
  const avg = t.expense / elapsed;
  const projected = avg * days;
  const total = budgets.find((b) => b.category === TOTAL_BUDGET);
  const expenses = thisM.filter((x) => x.kind === 'expense');
  const biggest = expenses.reduce((m, x) => (x.amount > (m?.amount || 0) ? x : m), null);
  const savingsRate = t.income ? (t.saving / t.income) * 100 : NaN;

  let budgetHtml = `<p class="muted" style="font-size:.86rem">No monthly budget set. <a href="budgets.html">Set a budget</a></p>`;
  if (total) {
    const pct = (t.expense / total.amount) * 100;
    const cls = pct >= 100 ? 'over' : pct >= 80 ? 'warn' : '';
    budgetHtml = `
      <div class="summary-progress">
        <div class="progress"><div class="progress-bar ${cls}" style="width:${Math.min(100, pct).toFixed(1)}%"></div></div>
        <div class="meta"><span>${escapeHtml(formatMoney(t.expense))} of ${escapeHtml(formatMoney(total.amount))}</span><span>${pct.toFixed(0)}% used</span></div>
      </div>`;
  }
  $('#summary').innerHTML = `
    ${budgetHtml}
    <div class="summary-rows">
      <div class="summary-row"><span>Spent this month</span><strong class="amount-expense">${escapeHtml(formatMoney(t.expense))}</strong></div>
      ${total ? `<div class="summary-row"><span>Budget remaining</span><strong class="${total.amount - t.expense < 0 ? 'danger-text' : 'success-text'}">${escapeHtml(formatMoney(total.amount - t.expense))}</strong></div>` : ''}
      <div class="summary-row"><span>Average per day</span><strong>${escapeHtml(formatMoney(avg))}</strong></div>
      <div class="summary-row"><span>Projected month-end spend</span><strong>${escapeHtml(formatMoney(projected))}</strong></div>
      <div class="summary-row"><span>Largest expense</span><strong>${biggest ? `${escapeHtml(biggest.category)} · ${escapeHtml(formatMoney(biggest.amount))}` : '—'}</strong></div>
      <div class="summary-row"><span>Savings rate</span><strong>${formatPercent(savingsRate)}</strong></div>
      <div class="summary-row"><span>Days left in month</span><strong>${days - elapsed}</strong></div>
    </div>`;
}

function renderRecent(all) {
  const box = $('#recent');
  const recent = all.slice(0, 7);
  if (!recent.length) {
    box.innerHTML = emptyState({
      icon: 'receipt', title: 'No transactions yet',
      text: 'Add your first income, expense or saving to see your dashboard come alive.',
      action: '<button type="button" class="btn btn-primary" data-add-tx-empty><i data-lucide="plus"></i>Add transaction</button>',
    });
    box.querySelector('[data-add-tx-empty]').addEventListener('click', () => document.querySelector('[data-add-tx]').click());
    return;
  }
  box.innerHTML = `<div class="tx-list">${recent.map((tx) => `
    <div class="tx-item" data-tx-id="${escapeHtml(tx.id)}" tabindex="0" role="button" aria-label="View ${escapeHtml(tx.category)} transaction">
      <span class="cat-icon cat-${escapeHtml(tx.kind)}"><i data-lucide="${categoryIcon(tx.category)}"></i></span>
      <div class="tx-main"><strong>${escapeHtml(tx.category)}</strong><small>${escapeHtml(tx.note || formatDate(tx.occurred_at))}</small></div>
      <div class="tx-side">${signedAmount(tx)}<small class="muted">${escapeHtml(formatDate(tx.occurred_at, { day: 'numeric', month: 'short' }))} · ${escapeHtml(formatTime(tx.occurred_at))}</small></div>
    </div>`).join('')}</div>`;
}

function renderIncomeExpenseChart(all) {
  const c = chartColors();
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(monthKey(), i - 5));
  const byMonth = Object.fromEntries(months.map((m) => [m, { income: 0, expense: 0, saving: 0 }]));
  for (const tx of all) {
    const m = txMonth(tx);
    if (byMonth[m] && byMonth[m][tx.kind] !== undefined) byMonth[m][tx.kind] += tx.amount;
  }
  renderChart('chart-income-expense', {
    type: 'bar',
    data: {
      labels: months.map((m) => monthLabel(m, { month: 'short' })),
      datasets: [
        { label: 'Income', data: months.map((m) => byMonth[m].income), backgroundColor: c.income, borderRadius: 8, maxBarThickness: 26 },
        { label: 'Expenses', data: months.map((m) => byMonth[m].expense), backgroundColor: c.expense, borderRadius: 8, maxBarThickness: 26 },
        { label: 'Savings', data: months.map((m) => byMonth[m].saving), backgroundColor: c.saving, borderRadius: 8, maxBarThickness: 26 },
      ],
    },
    options: { plugins: { tooltip: moneyTooltip, legend: { position: 'top', align: 'end' } }, scales: { x: categoryAxis(), y: moneyAxis() } },
  });
}

function renderCategoryChart(thisM) {
  const map = sumBy(thisM.filter((t) => t.kind === 'expense'), (t) => t.category);
  const entries = [...map.entries()].sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, v]) => s + v, 0);
  const box = $('#category-box');
  if (!entries.length) {
    box.innerHTML = emptyState({ icon: 'pie-chart', title: 'No spending this month', text: 'Expenses you add this month will be broken down here.' });
    return;
  }
  box.innerHTML = `<div class="chart-box doughnut"><canvas id="chart-category" aria-label="Spending by category"></canvas></div>
    <ul class="legend-list">${entries.slice(0, 6).map(([k, v], i) => `
      <li><span class="dot" style="background:${CHART_PALETTE[i % CHART_PALETTE.length]}"></span><span class="name">${escapeHtml(k)}</span>
      <span class="val">${escapeHtml(formatMoney(v))}</span><span class="pct">${((v / total) * 100).toFixed(0)}%</span></li>`).join('')}</ul>`;
  renderChart('chart-category', {
    type: 'doughnut',
    data: { labels: entries.map(([k]) => k), datasets: [{ data: entries.map(([, v]) => v), backgroundColor: CHART_PALETTE, borderWidth: 3, borderColor: chartColors().surface, hoverOffset: 6 }] },
    options: { cutout: '70%', plugins: { legend: { display: false }, tooltip: doughnutTooltip } },
  });
}

function renderSavingsChart(all) {
  const c = chartColors();
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(monthKey(), i - 11));
  const first = months[0];
  let running = all.filter((t) => t.kind === 'saving' && txMonth(t) < first).reduce((s, t) => s + t.amount, 0);
  const perMonth = sumBy(all.filter((t) => t.kind === 'saving'), txMonth);
  const data = months.map((m) => (running += perMonth.get(m) || 0));
  renderChart('chart-savings', {
    type: 'line',
    data: {
      labels: months.map((m) => monthLabel(m, { month: 'short' })),
      datasets: [{
        label: 'Total saved', data, borderColor: c.saving, borderWidth: 2.5, tension: 0.4, fill: true, pointRadius: 0, pointHoverRadius: 5,
        backgroundColor: (ctx) => gradient(ctx, '#10b981'),
      }],
    },
    options: { interaction: { intersect: false, mode: 'index' }, plugins: { legend: { display: false }, tooltip: moneyTooltip }, scales: { x: categoryAxis(), y: moneyAxis() } },
  });

  const goalBox = $('#goals-mini');
  if (!goals.length) {
    goalBox.innerHTML = `<p class="muted" style="font-size:.86rem;margin:.75rem 0 0">No savings goals yet. <a href="savings.html">Create a goal</a></p>`;
    return;
  }
  goalBox.innerHTML = goals.slice(0, 3).map((g) => {
    const pct = g.target_amount ? Math.min(100, (g.current_amount / g.target_amount) * 100) : 0;
    return `<div style="margin-top:.9rem">
      <div class="goal-meta" style="margin-bottom:.35rem"><strong style="color:var(--text)">${escapeHtml(g.name)}</strong><span>${pct.toFixed(0)}% · ${escapeHtml(formatMoney(g.current_amount, { compact: true }))} / ${escapeHtml(formatMoney(g.target_amount, { compact: true }))}</span></div>
      <div class="progress progress-sm"><div class="progress-bar" style="width:${pct}%;background:${escapeHtml(g.color)}"></div></div>
    </div>`;
  }).join('');
}

function render() {
  const all = getCachedTransactions();
  const key = monthKey();
  const prevKey = shiftMonth(key, -1);
  const thisM = all.filter((t) => txMonth(t) === key);
  const lastM = all.filter((t) => txMonth(t) === prevKey);
  renderStats(all, thisM, lastM);
  renderOverview(thisM, lastM);
  renderSummary(thisM);
  renderRecent(all);
  renderIncomeExpenseChart(all);
  renderCategoryChart(thisM);
  renderSavingsChart(all);
  refreshIcons();
}

async function load() {
  try {
    await fetchTransactions({ force: true });
    [goals, budgets] = await Promise.all([
      fetchGoals().catch(() => []),
      fetchBudgets(monthKey()).catch(() => []),
    ]);
    render();
  } catch (err) {
    renderPageError($('#dash-content'), err.message, () => window.location.reload());
  }
}

async function main() {
  ({ user, settings } = await initApp('dashboard'));
  const name = (settings.display_name || user.email.split('@')[0]).split(' ')[0];
  $('#greeting').textContent = `${greeting()}, ${name}`;
  $('#today').textContent = new Date().toLocaleDateString('en-US', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  bindTransactionActions($('#recent'), (id) => getCachedTransactions().find((t) => t.id === id));
  await load();

  onChange('transactions', async ({ remote }) => {
    if (remote) await fetchTransactions({ force: true });
    render();
  });
  onChange('goals', async () => { goals = await fetchGoals().catch(() => goals); render(); });
  onChange('budgets', async () => { budgets = await fetchBudgets(monthKey()).catch(() => budgets); render(); });
  onChange('settings', render);
  document.addEventListener('pft:theme', render);
}

main();
