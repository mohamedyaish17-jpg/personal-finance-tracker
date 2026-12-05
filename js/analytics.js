/**
 * Analytics: monthly income, monthly expenses, savings growth, category
 * breakdown, income vs expense comparison, daily spending and 12-month
 * trends, for any selected month/year. All from Supabase transactions.
 */
import { initApp, renderPageError } from './layout.js';
import { fetchTransactions, getCachedTransactions, onChange } from './data.js';
import {
  $, $$, setupMonthPicker, yearRange, monthKey, shiftMonth, monthLabel, txMonth, totals, sumBy,
  formatMoney, escapeHtml, emptyState, refreshIcons, CHART_PALETTE, daysInMonth, percentChange, formatPercent,
} from './utils.js';
import {
  renderChart, moneyAxis, categoryAxis, moneyTooltip, doughnutTooltip, chartColors, gradient, hexToRgba,
} from './charts.js';

let picker;

function monthsOfYear(y) {
  return Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
}

function aggregate(all, months) {
  const map = Object.fromEntries(months.map((m) => [m, { income: 0, expense: 0, saving: 0 }]));
  for (const t of all) {
    const m = txMonth(t);
    if (map[m] && map[m][t.kind] !== undefined) map[m][t.kind] += t.amount;
  }
  return map;
}

function insightCard(icon, cls, label, value, note) {
  return `<div class="card insight"><span class="stat-icon ${cls}"><i data-lucide="${icon}"></i></span>
    <div style="min-width:0"><small>${escapeHtml(label)}</small><strong>${value}</strong><div class="muted">${note}</div></div></div>`;
}

function renderInsights(all, key) {
  const cur = totals(all.filter((t) => txMonth(t) === key));
  const prev = totals(all.filter((t) => txMonth(t) === shiftMonth(key, -1)));
  const cats = [...sumBy(all.filter((t) => t.kind === 'expense' && txMonth(t) === key), (t) => t.category).entries()].sort((a, b) => b[1] - a[1]);
  const rate = cur.income ? (cur.saving / cur.income) * 100 : NaN;
  const chg = (c, p) => {
    const pct = percentChange(c, p);
    return pct === null ? 'No data last month' : `${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct).toFixed(0)}% vs last month`;
  };
  const isCurrent = key === monthKey();
  const days = isCurrent ? new Date().getDate() : daysInMonth(key);
  $('#insights').innerHTML =
    insightCard('arrow-down-left', 'cat-income', 'Income', escapeHtml(formatMoney(cur.income)), chg(cur.income, prev.income)) +
    insightCard('arrow-up-right', 'cat-expense', 'Expenses', escapeHtml(formatMoney(cur.expense)), chg(cur.expense, prev.expense)) +
    insightCard('percent', 'cat-saving', 'Savings rate', formatPercent(rate, 1), `${escapeHtml(formatMoney(cur.saving))} saved`) +
    insightCard('flame', 'cat-expense', 'Top category', cats[0] ? escapeHtml(cats[0][0]) : '—',
      cats[0] ? `${escapeHtml(formatMoney(cats[0][1]))} · avg ${escapeHtml(formatMoney(cur.expense / days))}/day` : 'No expenses');
}

function highlight(color, months, key) {
  return months.map((m) => (m === key ? color : hexToRgba(color, 0.45)));
}

function render() {
  const all = getCachedTransactions();
  const key = picker.get();
  const year = key.slice(0, 4);
  const months = monthsOfYear(year);
  const agg = aggregate(all, months);
  const labels = months.map((m) => monthLabel(m, { month: 'short' }));
  const c = chartColors();

  $$('.year-label').forEach((el) => { el.textContent = `January – December ${year}`; });
  $$('.month-label').forEach((el) => { el.textContent = monthLabel(key); });
  $('#a-subtitle').textContent = `Showing ${monthLabel(key)} and the year ${year}.`;

  renderInsights(all, key);

  // 1. Monthly income
  renderChart('c-income', {
    type: 'bar',
    data: { labels, datasets: [{ label: 'Income', data: months.map((m) => agg[m].income), backgroundColor: highlight(c.income, months, key), borderRadius: 8, maxBarThickness: 34 }] },
    options: { plugins: { legend: { display: false }, tooltip: moneyTooltip }, scales: { x: categoryAxis(), y: moneyAxis() } },
  });

  // 2. Monthly expenses
  renderChart('c-expense', {
    type: 'bar',
    data: { labels, datasets: [{ label: 'Expenses', data: months.map((m) => agg[m].expense), backgroundColor: highlight(c.expense, months, key), borderRadius: 8, maxBarThickness: 34 }] },
    options: { plugins: { legend: { display: false }, tooltip: moneyTooltip }, scales: { x: categoryAxis(), y: moneyAxis() } },
  });

  // 3. Savings growth (cumulative, including everything saved before this year)
  let running = all.filter((t) => t.kind === 'saving' && txMonth(t) < months[0]).reduce((s, t) => s + t.amount, 0);
  const cumulative = months.map((m) => (running += agg[m].saving));
  renderChart('c-savings', {
    data: {
      labels,
      datasets: [
        { type: 'line', label: 'Total saved', data: cumulative, borderColor: c.saving, borderWidth: 2.5, tension: 0.35, fill: true, pointRadius: 3, pointBackgroundColor: c.saving, backgroundColor: (ctx) => gradient(ctx, '#10b981', 0.22), order: 1 },
        { type: 'bar', label: 'Saved this month', data: months.map((m) => agg[m].saving), backgroundColor: hexToRgba('#10b981', 0.3), borderRadius: 6, maxBarThickness: 26, order: 2 },
      ],
    },
    options: { interaction: { intersect: false, mode: 'index' }, plugins: { tooltip: moneyTooltip, legend: { position: 'top', align: 'end' } }, scales: { x: categoryAxis(), y: moneyAxis() } },
  });

  // 4. Expense category breakdown (selected month)
  const cats = [...sumBy(all.filter((t) => t.kind === 'expense' && txMonth(t) === key), (t) => t.category).entries()].sort((a, b) => b[1] - a[1]);
  const catTotal = cats.reduce((s, [, v]) => s + v, 0);
  const catBox = $('#c-category-box');
  if (!cats.length) {
    catBox.innerHTML = emptyState({ icon: 'pie-chart', title: `No expenses in ${monthLabel(key)}`, text: 'Pick another month or add expenses.' });
  } else {
    catBox.innerHTML = `<div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:1rem;align-items:center" class="cat-split">
      <div class="chart-box doughnut"><canvas id="c-category" aria-label="Expense category breakdown chart"></canvas></div>
      <ul class="legend-list" style="margin:0">${cats.slice(0, 8).map(([k, v], i) => `
        <li><span class="dot" style="background:${CHART_PALETTE[i % CHART_PALETTE.length]}"></span><span class="name">${escapeHtml(k)}</span><span class="pct">${((v / catTotal) * 100).toFixed(0)}%</span></li>`).join('')}</ul>
    </div>`;
    renderChart('c-category', {
      type: 'doughnut',
      data: { labels: cats.map(([k]) => k), datasets: [{ data: cats.map(([, v]) => v), backgroundColor: CHART_PALETTE, borderWidth: 3, borderColor: c.surface, hoverOffset: 6 }] },
      options: { cutout: '66%', plugins: { legend: { display: false }, tooltip: doughnutTooltip } },
    });
  }

  // 5. Income vs expense comparison
  renderChart('c-compare', {
    data: {
      labels,
      datasets: [
        { type: 'bar', label: 'Income', data: months.map((m) => agg[m].income), backgroundColor: c.income, borderRadius: 6, maxBarThickness: 18, order: 2 },
        { type: 'bar', label: 'Expenses', data: months.map((m) => agg[m].expense), backgroundColor: c.expense, borderRadius: 6, maxBarThickness: 18, order: 2 },
        { type: 'line', label: 'Difference', data: months.map((m) => agg[m].income - agg[m].expense), borderColor: c.primary === '#3b82f6' ? '#e2e8f0' : '#0f2a5c', borderWidth: 2, borderDash: [5, 4], pointRadius: 2, tension: 0.3, order: 1 },
      ],
    },
    options: { interaction: { intersect: false, mode: 'index' }, plugins: { tooltip: moneyTooltip, legend: { position: 'top', align: 'end' } }, scales: { x: categoryAxis(), y: moneyAxis() } },
  });

  // 6. Daily spending (selected month)
  const days = daysInMonth(key);
  const daily = Array(days).fill(0);
  for (const t of all) {
    if (t.kind !== 'expense' || txMonth(t) !== key) continue;
    const d = new Date(t.occurred_at).getDate();
    if (d >= 1 && d <= days) daily[d - 1] += t.amount;
  }
  let acc = 0;
  const cumulativeDaily = daily.map((v) => (acc += v));
  renderChart('c-daily', {
    data: {
      labels: daily.map((_, i) => String(i + 1)),
      datasets: [
        { type: 'bar', label: 'Spent', data: daily, backgroundColor: hexToRgba('#ef4444', 0.75), borderRadius: 4, maxBarThickness: 14, yAxisID: 'y', order: 2 },
        { type: 'line', label: 'Cumulative', data: cumulativeDaily, borderColor: c.income, borderWidth: 2, pointRadius: 0, tension: 0.3, yAxisID: 'y1', order: 1 },
      ],
    },
    options: {
      interaction: { intersect: false, mode: 'index' },
      plugins: { tooltip: { ...moneyTooltip, callbacks: { ...moneyTooltip.callbacks, title: (items) => `${monthLabel(key, { month: 'short' })} ${items[0].label}` } }, legend: { position: 'top', align: 'end' } },
      scales: { x: categoryAxis({ ticks: { maxTicksLimit: 10, maxRotation: 0 } }), y: moneyAxis(), y1: moneyAxis({ position: 'right', grid: { display: false } }) },
    },
  });

  // 7. Monthly financial trends (12 months ending at selected month)
  const trendMonths = Array.from({ length: 12 }, (_, i) => shiftMonth(key, i - 11));
  const tagg = aggregate(all, trendMonths);
  const line = (label, color, data, dash) => ({ label, data, borderColor: color, backgroundColor: color, borderWidth: 2.5, tension: 0.35, pointRadius: 2.5, pointHoverRadius: 5, borderDash: dash || [] });
  renderChart('c-trends', {
    type: 'line',
    data: {
      labels: trendMonths.map((m) => monthLabel(m, { month: 'short', year: '2-digit' })),
      datasets: [
        line('Income', c.income, trendMonths.map((m) => tagg[m].income)),
        line('Expenses', c.expense, trendMonths.map((m) => tagg[m].expense)),
        line('Savings', c.saving, trendMonths.map((m) => tagg[m].saving)),
        line('Net balance', '#8b5cf6', trendMonths.map((m) => tagg[m].income - tagg[m].expense - tagg[m].saving), [6, 4]),
      ],
    },
    options: { interaction: { intersect: false, mode: 'index' }, plugins: { tooltip: moneyTooltip, legend: { position: 'top', align: 'end' } }, scales: { x: categoryAxis(), y: moneyAxis({ beginAtZero: false }) } },
  });

  refreshIcons();
}

async function main() {
  await initApp('analytics');
  const params = new URLSearchParams(window.location.search);
  const initial = /^\d{4}-\d{2}$/.test(params.get('month') || '') ? params.get('month') : monthKey();
  picker = setupMonthPicker('a', {
    initial,
    onChange: (k) => { history.replaceState(null, '', `?month=${k}`); render(); },
  });
  try {
    await fetchTransactions({ force: true });
  } catch (err) {
    renderPageError($('#a-content'), err.message, () => window.location.reload());
    return;
  }
  picker.setYears(...yearRange(getCachedTransactions()));
  render();
  onChange('transactions', async ({ remote }) => {
    if (remote) await fetchTransactions({ force: true });
    render();
  });
  onChange('settings', render);
  document.addEventListener('pft:theme', render);
}

main();
