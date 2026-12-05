/**
 * Monthly report: key metrics for a selected month, breakdowns,
 * full transaction list, and export to CSV / PDF (jsPDF + AutoTable)
 * or print.
 */
import { initApp, renderPageError } from './layout.js';
import { fetchTransactions, getCachedTransactions, onChange } from './data.js';
import { getCurrentUser } from './auth.js';
import {
  $, setupMonthPicker, yearRange, monthKey, shiftMonth, monthLabel, txMonth, totals, sumBy, formatMoney,
  escapeHtml, refreshIcons, emptyState, daysInMonth, percentChange, formatDate, formatTime, formatDateTime,
  kindBadge, signedAmount, toCSV, downloadFile, toast, KIND_META, getCurrency, setButtonLoading, dateKey,
} from './utils.js';

let picker;
let displayName = '';

/* ---------- Computation ---------- */
function computeReport(key) {
  const all = getCachedTransactions();
  const list = all.filter((t) => txMonth(t) === key).sort((a, b) => new Date(a.occurred_at) - new Date(b.occurred_at));
  const prevList = all.filter((t) => txMonth(t) === shiftMonth(key, -1));
  const t = totals(list);
  const p = totals(prevList);
  const expenseCats = [...sumBy(list.filter((x) => x.kind === 'expense'), (x) => x.category).entries()].sort((a, b) => b[1] - a[1]);
  const incomeCats = [...sumBy(list.filter((x) => x.kind === 'income'), (x) => x.category).entries()].sort((a, b) => b[1] - a[1]);
  const savingCats = [...sumBy(list.filter((x) => x.kind === 'saving'), (x) => x.category).entries()].sort((a, b) => b[1] - a[1]);
  const largest = list.reduce((m, x) => (!m || x.amount > m.amount ? x : m), null);
  const now = new Date();
  const isCurrent = key === monthKey(now);
  const isFuture = key > monthKey(now);
  const days = isCurrent ? now.getDate() : daysInMonth(key);
  const counts = { income: 0, expense: 0, saving: 0 };
  list.forEach((x) => { if (counts[x.kind] !== undefined) counts[x.kind]++; });
  return {
    key, list, t, p, expenseCats, incomeCats, savingCats, largest, counts, isCurrent, isFuture,
    daysCounted: days,
    avgDaily: days ? t.expense / days : 0,
    savingsRate: t.income ? (t.saving / t.income) * 100 : null,
  };
}

const change = (c, p, higherIsGood = true) => {
  const pct = percentChange(c, p);
  if (pct === null) return 'No data previous month';
  if (Math.abs(pct) < 0.5) return 'Same as previous month';
  const good = (pct > 0) === higherIsGood;
  return `<span class="${good ? 'success-text' : 'danger-text'}">${pct > 0 ? '▲' : '▼'} ${Math.abs(pct).toFixed(0)}%</span> vs previous month`;
};

/* ---------- HTML report ---------- */
function breakdownTable(entries, total, kind) {
  if (!entries.length) return '<p class="muted" style="font-size:.9rem">None this month.</p>';
  return `<div class="table-wrap"><table class="table">
    <thead><tr><th>Category</th><th>Share</th><th class="num">Amount</th></tr></thead>
    <tbody>${entries.map(([k, v]) => {
      const pct = total ? (v / total) * 100 : 0;
      return `<tr><td><strong>${escapeHtml(k)}</strong></td>
        <td><div class="bar-cell"><div class="progress progress-sm"><div class="progress-bar" style="width:${pct.toFixed(1)}%;background:var(--${kind})"></div></div><span class="muted" style="font-size:.8rem;width:38px">${pct.toFixed(0)}%</span></div></td>
        <td class="num"><span class="amount amount-${kind}">${escapeHtml(formatMoney(v))}</span></td></tr>`;
    }).join('')}</tbody></table></div>`;
}

function render() {
  const r = computeReport(picker.get());
  const box = $('#report');
  const user = getCurrentUser();
  const top = r.expenseCats[0];
  const head = `
    <header class="report-head">
      <div>
        <h2>Financial Report · ${escapeHtml(monthLabel(r.key))}</h2>
        <p>${escapeHtml(displayName || user?.email || '')}${r.isCurrent ? ' · Month in progress' : ''}</p>
      </div>
      <div class="report-meta">Generated ${escapeHtml(formatDateTime(new Date().toISOString()))}<br>Currency: ${escapeHtml(getCurrency())}</div>
    </header>`;

  if (!r.list.length) {
    box.innerHTML = head + emptyState({
      icon: 'file-x', title: `No transactions in ${monthLabel(r.key)}`,
      text: 'Choose another month, or add transactions for this month to build the report.',
    });
    refreshIcons();
    return;
  }

  box.innerHTML = `${head}
    <section class="report-metrics" aria-label="Key figures">
      <div class="metric"><small>Total income</small><strong class="amount-income">${escapeHtml(formatMoney(r.t.income))}</strong><span>${change(r.t.income, r.p.income)}</span></div>
      <div class="metric"><small>Total expenses</small><strong class="amount-expense">${escapeHtml(formatMoney(r.t.expense))}</strong><span>${change(r.t.expense, r.p.expense, false)}</span></div>
      <div class="metric"><small>Total savings</small><strong class="amount-saving">${escapeHtml(formatMoney(r.t.saving))}</strong><span>${r.savingsRate === null ? 'No income recorded' : `${r.savingsRate.toFixed(1)}% of income`}</span></div>
      <div class="metric"><small>Monthly balance</small><strong class="${r.t.balance < 0 ? 'danger-text' : ''}">${escapeHtml(formatMoney(r.t.balance))}</strong><span>Income − expenses − savings</span></div>
      <div class="metric"><small>Highest spending category</small><strong>${top ? escapeHtml(top[0]) : '—'}</strong><span>${top ? `${escapeHtml(formatMoney(top[1]))} · ${((top[1] / r.t.expense) * 100).toFixed(0)}% of spending` : 'No expenses'}</span></div>
      <div class="metric"><small>Largest transaction</small><strong>${r.largest ? escapeHtml(formatMoney(r.largest.amount)) : '—'}</strong><span>${r.largest ? `${escapeHtml(r.largest.category)} (${KIND_META[r.largest.kind]?.label || r.largest.kind}) · ${escapeHtml(formatDate(r.largest.occurred_at, { day: 'numeric', month: 'short' }))}` : ''}</span></div>
      <div class="metric"><small>Average daily expenses</small><strong>${escapeHtml(formatMoney(r.avgDaily))}</strong><span>Over ${r.daysCounted} day${r.daysCounted === 1 ? '' : 's'}</span></div>
      <div class="metric"><small>Number of transactions</small><strong>${r.list.length}</strong><span>${r.counts.income} income · ${r.counts.expense} expense · ${r.counts.saving} saving</span></div>
    </section>

    <section class="report-section">
      <h3><i data-lucide="pie-chart"></i>Expenses by category</h3>
      ${breakdownTable(r.expenseCats, r.t.expense, 'expense')}
    </section>
    <div class="report-cols">
      <section class="report-section"><h3><i data-lucide="arrow-down-left"></i>Income by source</h3>${breakdownTable(r.incomeCats, r.t.income, 'income')}</section>
      <section class="report-section"><h3><i data-lucide="piggy-bank"></i>Savings by fund</h3>${breakdownTable(r.savingCats, r.t.saving, 'saving')}</section>
    </div>

    <section class="report-section">
      <h3><i data-lucide="list"></i>All transactions (${r.list.length})</h3>
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Type</th><th class="num">Amount</th></tr></thead>
        <tbody>${r.list.map((t) => `<tr>
          <td class="cell-date">${escapeHtml(formatDate(t.occurred_at, { day: 'numeric', month: 'short' }))}<small>${escapeHtml(formatTime(t.occurred_at))}</small></td>
          <td><strong>${escapeHtml(t.category)}</strong></td>
          <td class="cell-note">${t.note ? escapeHtml(t.note) : '<span class="muted">—</span>'}</td>
          <td>${kindBadge(t.kind)}</td>
          <td class="num">${signedAmount(t)}</td></tr>`).join('')}</tbody>
      </table></div>
    </section>
    <footer class="report-foot">My Money Manager · Report for ${escapeHtml(monthLabel(r.key))} · Amounts in ${escapeHtml(getCurrency())}</footer>`;
  refreshIcons();
}

/* ---------- CSV ---------- */
function exportCSV() {
  const r = computeReport(picker.get());
  if (!r.list.length) { toast('No transactions in this month to export.', 'info'); return; }
  const cur = getCurrency();
  const n = (v) => Number(v || 0).toFixed(2);
  const rows = [
    [`Financial Report - ${monthLabel(r.key)}`], [`Generated`, new Date().toISOString()], ['Currency', cur], [],
    ['Summary', 'Value'],
    ['Total income', n(r.t.income)], ['Total expenses', n(r.t.expense)], ['Total savings', n(r.t.saving)],
    ['Monthly balance', n(r.t.balance)],
    ['Highest spending category', r.expenseCats[0] ? `${r.expenseCats[0][0]} (${n(r.expenseCats[0][1])})` : '-'],
    ['Largest transaction', r.largest ? `${r.largest.category} ${r.largest.kind} (${n(r.largest.amount)})` : '-'],
    ['Average daily expenses', n(r.avgDaily)], ['Number of transactions', r.list.length], [],
    ['Expenses by category', 'Amount', 'Share %'],
    ...r.expenseCats.map(([k, v]) => [k, n(v), ((v / r.t.expense) * 100).toFixed(1)]), [],
    ['Income by source', 'Amount'], ...r.incomeCats.map(([k, v]) => [k, n(v)]), [],
    ['Savings by fund', 'Amount'], ...r.savingCats.map(([k, v]) => [k, n(v)]), [],
    ['Date', 'Time', 'Type', 'Category', 'Amount', 'Note'],
    ...r.list.map((t) => {
      const d = new Date(t.occurred_at);
      return [dateKey(d), d.toTimeString().slice(0, 5), t.kind, t.category, n(t.amount), t.note || ''];
    }),
  ];
  downloadFile(`report-${r.key}.csv`, toCSV(rows));
  toast('CSV report downloaded.');
}

/* ---------- PDF ---------- */
const pdfSafe = (s) => String(s ?? '').replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');

function exportPDF() {
  const r = computeReport(picker.get());
  if (!r.list.length) { toast('No transactions in this month to export.', 'info'); return; }
  if (!window.jspdf?.jsPDF) {
    toast('PDF library failed to load. Using Print instead: choose "Save as PDF".', 'warning');
    window.print();
    return;
  }
  const btn = $('#r-pdf');
  setButtonLoading(btn, true, 'Creating…');
  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: 'mm', format: 'a4' });
    if (typeof doc.autoTable !== 'function') throw new Error('PDF table plugin failed to load.');
    const money = (v) => pdfSafe(formatMoney(v, { display: 'code' }));
    const W = doc.internal.pageSize.getWidth();
    const navy = [15, 42, 92];

    doc.setFillColor(...navy);
    doc.rect(0, 0, W, 34, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.text('Financial Report', 14, 15);
    doc.setFontSize(12);
    doc.setFont('helvetica', 'normal');
    doc.text(pdfSafe(monthLabel(r.key)), 14, 23);
    doc.setFontSize(9);
    doc.text(pdfSafe(displayName || getCurrentUser()?.email || ''), W - 14, 15, { align: 'right' });
    doc.text(`Generated ${pdfSafe(new Date().toLocaleString('en-US'))}`, W - 14, 21, { align: 'right' });
    doc.text(`Currency: ${getCurrency()}`, W - 14, 27, { align: 'right' });

    const top = r.expenseCats[0];
    doc.autoTable({
      startY: 42,
      head: [['Metric', 'Value', 'Metric', 'Value']],
      body: [
        ['Total income', money(r.t.income), 'Highest spending category', top ? pdfSafe(`${top[0]} (${money(top[1])})`) : '-'],
        ['Total expenses', money(r.t.expense), 'Largest transaction', r.largest ? pdfSafe(`${money(r.largest.amount)} - ${r.largest.category}`) : '-'],
        ['Total savings', money(r.t.saving), 'Average daily expenses', money(r.avgDaily)],
        ['Monthly balance', money(r.t.balance), 'Number of transactions', String(r.list.length)],
      ],
      theme: 'grid',
      headStyles: { fillColor: navy, textColor: 255, fontStyle: 'bold' },
      styles: { fontSize: 9, cellPadding: 3 },
      columnStyles: { 0: { fontStyle: 'bold' }, 2: { fontStyle: 'bold' } },
    });

    const section = (title, head, body, color) => {
      let y = doc.lastAutoTable.finalY + 10;
      if (y > 260) { doc.addPage(); y = 20; }
      doc.setTextColor(15, 23, 42);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(title, 14, y);
      doc.autoTable({
        startY: y + 3, head: [head], body: body.length ? body : [['None', ...head.slice(1).map(() => '')]],
        theme: 'striped', headStyles: { fillColor: color, textColor: 255 }, styles: { fontSize: 9, cellPadding: 2.5 },
        columnStyles: { [head.length - 1]: { halign: 'right' } },
        didParseCell: (d) => { if (d.column.index === head.length - 1) d.cell.styles.halign = 'right'; },
      });
    };
    const pct = (v, total) => (total ? `${((v / total) * 100).toFixed(1)}%` : '-');
    section('Expenses by category', ['Category', 'Share', 'Amount'], r.expenseCats.map(([k, v]) => [pdfSafe(k), pct(v, r.t.expense), money(v)]), [239, 68, 68]);
    section('Income by source', ['Source', 'Share', 'Amount'], r.incomeCats.map(([k, v]) => [pdfSafe(k), pct(v, r.t.income), money(v)]), [59, 130, 246]);
    section('Savings by fund', ['Fund', 'Share', 'Amount'], r.savingCats.map(([k, v]) => [pdfSafe(k), pct(v, r.t.saving), money(v)]), [16, 185, 129]);
    section('All transactions', ['Date', 'Type', 'Category', 'Note', 'Amount'], r.list.map((t) => [
      pdfSafe(`${formatDate(t.occurred_at, { day: '2-digit', month: 'short' })} ${formatTime(t.occurred_at)}`),
      KIND_META[t.kind]?.label || t.kind, pdfSafe(t.category), pdfSafe((t.note || '').slice(0, 80)),
      `${t.kind === 'income' ? '+' : t.kind === 'expense' ? '-' : ''}${money(t.amount)}`,
    ]), navy);

    const pages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184);
      doc.text(`My Money Manager - ${pdfSafe(monthLabel(r.key))}`, 14, 290);
      doc.text(`Page ${i} of ${pages}`, W - 14, 290, { align: 'right' });
    }
    doc.save(`report-${r.key}.pdf`);
    toast('PDF report downloaded.');
  } catch (err) {
    console.error(err);
    toast(`Could not create PDF: ${err.message}`, 'error');
  } finally {
    setButtonLoading(btn, false);
  }
}

/* ---------- Boot ---------- */
async function main() {
  const { settings, user } = await initApp('reports');
  displayName = settings.display_name || user.email;
  const params = new URLSearchParams(window.location.search);
  const initial = /^\d{4}-\d{2}$/.test(params.get('month') || '') ? params.get('month') : monthKey();
  picker = setupMonthPicker('r', { initial, onChange: (k) => { history.replaceState(null, '', `?month=${k}`); render(); } });
  try {
    await fetchTransactions({ force: true });
  } catch (err) {
    renderPageError($('#report'), err.message, () => window.location.reload());
    return;
  }
  picker.setYears(...yearRange(getCachedTransactions()));
  render();
  $('#r-csv').addEventListener('click', exportCSV);
  $('#r-pdf').addEventListener('click', exportPDF);
  $('#r-print').addEventListener('click', () => window.print());
  onChange('transactions', async ({ remote }) => {
    if (remote) await fetchTransactions({ force: true });
    render();
  });
  onChange('settings', ({ settings: s }) => { if (s?.display_name) displayName = s.display_name; render(); });
}

main();
