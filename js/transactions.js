/**
 * Transaction history: search, filters (type, category, date range),
 * sorting, monthly grouping, pagination, table (desktop) / cards (mobile),
 * view / edit / delete, CSV export.
 */
import { initApp, renderPageError } from './layout.js';
import { fetchTransactions, getCachedTransactions, onChange } from './data.js';
import { openTransactionModal, bindTransactionActions } from './transaction-form.js';
import {
  $, CATEGORIES, KIND_META, escapeHtml, refreshIcons, emptyState, debounce, formatMoney, formatDate,
  formatTime, kindBadge, signedAmount, categoryIcon, txMonth, monthLabel, totals, downloadFile,
  transactionsToCSV, dateKey, toast,
} from './utils.js';

const state = { search: '', type: '', category: '', from: '', to: '', sort: 'newest', page: 1, pageSize: 25 };
let filtered = [];

/* ---------- URL <-> state ---------- */
function readUrl() {
  const p = new URLSearchParams(window.location.search);
  for (const k of ['search', 'type', 'category', 'from', 'to', 'sort']) if (p.get(k)) state[k] = p.get(k);
  if (!['income', 'expense', 'saving', ''].includes(state.type)) state.type = '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(state.from)) state.from = '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(state.to)) state.to = '';
  if (!['newest', 'oldest', 'amount-desc', 'amount-asc'].includes(state.sort)) state.sort = 'newest';
  const size = Number(localStorage.getItem('pft-page-size'));
  if ([10, 25, 50, 100].includes(size)) state.pageSize = size;
}

function writeUrl() {
  const p = new URLSearchParams();
  for (const k of ['search', 'type', 'category', 'from', 'to']) if (state[k]) p.set(k, state[k]);
  if (state.sort !== 'newest') p.set('sort', state.sort);
  const qs = p.toString();
  history.replaceState(null, '', qs ? `?${qs}` : window.location.pathname);
}

function syncControls() {
  $('#f-search').value = state.search;
  $('#f-type').value = state.type;
  fillCategories();
  $('#f-category').value = state.category;
  $('#f-from').value = state.from;
  $('#f-to').value = state.to;
  $('#f-sort').value = state.sort;
  $('#page-size').value = String(state.pageSize);
}

function fillCategories() {
  const sel = $('#f-category');
  const used = new Set(getCachedTransactions().filter((t) => !state.type || t.kind === state.type).map((t) => t.category));
  let html = '<option value="">All categories</option>';
  const kinds = state.type ? [state.type] : ['expense', 'income', 'saving'];
  const seen = new Set();
  for (const k of kinds) {
    html += `<optgroup label="${KIND_META[k].label}">`;
    for (const c of CATEGORIES[k]) {
      if (!state.type && seen.has(c)) continue;
      seen.add(c);
      html += `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`;
    }
    html += '</optgroup>';
  }
  const legacy = [...used].filter((c) => !seen.has(c)).sort();
  if (legacy.length) {
    html += '<optgroup label="Other categories">';
    legacy.forEach((c) => { html += `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`; });
    html += '</optgroup>';
  }
  const current = state.category;
  sel.innerHTML = html;
  if ([...sel.options].some((o) => o.value === current)) sel.value = current;
  else { sel.value = ''; state.category = ''; }
}

/* ---------- Filtering ---------- */
function applyFilters() {
  const q = state.search.trim().toLowerCase();
  const from = state.from ? new Date(`${state.from}T00:00:00`) : null;
  const to = state.to ? new Date(`${state.to}T23:59:59.999`) : null;
  filtered = getCachedTransactions().filter((t) => {
    if (state.type && t.kind !== state.type) return false;
    if (state.category && t.category !== state.category) return false;
    const d = new Date(t.occurred_at);
    if (from && d < from) return false;
    if (to && d > to) return false;
    if (q) {
      const hay = `${t.category} ${t.note} ${t.kind} ${Number(t.amount).toFixed(2)} ${formatDate(t.occurred_at)}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const dir = state.sort === 'oldest' ? 1 : -1;
  if (state.sort.startsWith('amount')) {
    const ad = state.sort === 'amount-asc' ? 1 : -1;
    filtered.sort((a, b) => ad * (a.amount - b.amount) || new Date(b.occurred_at) - new Date(a.occurred_at));
  } else {
    filtered.sort((a, b) => dir * (new Date(a.occurred_at) - new Date(b.occurred_at)) || dir * (new Date(a.created_at) - new Date(b.created_at)));
  }
}

function isFiltered() {
  return Boolean(state.search || state.type || state.category || state.from || state.to);
}

/* ---------- Rendering ---------- */
function row(t) {
  return `<tr data-tx-id="${escapeHtml(t.id)}" tabindex="0">
    <td class="td-icon"><span class="cat-icon cat-${escapeHtml(t.kind)}"><i data-lucide="${categoryIcon(t.category)}"></i></span></td>
    <td class="td-date cell-date">${escapeHtml(formatDate(t.occurred_at))}<small>${escapeHtml(formatTime(t.occurred_at))}</small></td>
    <td class="td-cat"><div class="cell-cat"><span class="cat-icon cat-${escapeHtml(t.kind)}"><i data-lucide="${categoryIcon(t.category)}"></i></span>${escapeHtml(t.category)}</div></td>
    <td class="td-note cell-note" title="${escapeHtml(t.note)}">${t.note ? escapeHtml(t.note) : '<span class="muted">—</span>'}</td>
    <td class="td-type">${kindBadge(t.kind)}</td>
    <td class="td-amount num">${signedAmount(t)}</td>
    <td class="td-actions"><div class="row-actions">
      <button type="button" class="icon-btn sm" data-action="view" aria-label="View details"><i data-lucide="eye"></i></button>
      <button type="button" class="icon-btn sm" data-action="edit" aria-label="Edit"><i data-lucide="pencil"></i></button>
      <button type="button" class="icon-btn sm danger" data-action="delete" aria-label="Delete"><i data-lucide="trash-2"></i></button>
    </div></td>
  </tr>`;
}

function renderSummary() {
  const t = totals(filtered);
  $('#f-summary').innerHTML = `
    <span><strong style="color:var(--text)">${filtered.length}</strong> transaction${filtered.length === 1 ? '' : 's'}</span>
    <span>Income <strong class="amount-income">${escapeHtml(formatMoney(t.income))}</strong></span>
    <span>Expenses <strong class="amount-expense">${escapeHtml(formatMoney(t.expense))}</strong></span>
    <span>Savings <strong class="amount-saving">${escapeHtml(formatMoney(t.saving))}</strong></span>`;
  $('#f-clear').hidden = !isFiltered();
}

function renderTable() {
  const box = $('#tx-table');
  const all = getCachedTransactions();
  if (!all.length) {
    box.innerHTML = emptyState({
      icon: 'receipt', title: 'No transactions yet',
      text: 'Your transaction history will appear here once you add your first entry.',
      action: '<button type="button" class="btn btn-primary" data-add-tx-page><i data-lucide="plus"></i>Add transaction</button>',
    });
    $('#pagination').hidden = true;
    refreshIcons();
    return;
  }
  if (!filtered.length) {
    box.innerHTML = emptyState({
      icon: 'search-x', title: 'No matching transactions', text: 'Try a different search or clear the filters.',
      action: '<button type="button" class="btn btn-ghost" data-clear-filters><i data-lucide="x"></i>Clear filters</button>',
    });
    $('#pagination').hidden = true;
    refreshIcons();
    return;
  }
  const pages = Math.max(1, Math.ceil(filtered.length / state.pageSize));
  state.page = Math.min(Math.max(1, state.page), pages);
  const start = (state.page - 1) * state.pageSize;
  const slice = filtered.slice(start, start + state.pageSize);

  // Month totals across the whole filtered set (not just the page)
  const monthTotals = new Map();
  for (const t of filtered) {
    const m = txMonth(t);
    if (!monthTotals.has(m)) monthTotals.set(m, []);
    monthTotals.get(m).push(t);
  }
  const grouped = !state.sort.startsWith('amount');
  let body = '';
  let lastMonth = null;
  for (const t of slice) {
    const m = txMonth(t);
    if (grouped && m !== lastMonth) {
      const mt = totals(monthTotals.get(m));
      body += `<tr class="group-row"><td colspan="7"><div style="display:flex;justify-content:space-between;gap:1rem;flex-wrap:wrap;align-items:center">
        <span><i data-lucide="calendar" style="width:15px;height:15px;vertical-align:-2px;margin-right:6px"></i>${escapeHtml(monthLabel(m))} · ${monthTotals.get(m).length}</span>
        <span class="group-totals"><span class="amount-income">+${escapeHtml(formatMoney(mt.income))}</span><span class="amount-expense">−${escapeHtml(formatMoney(mt.expense))}</span><span class="amount-saving">${escapeHtml(formatMoney(mt.saving))} saved</span></span>
      </div></td></tr>`;
      lastMonth = m;
    }
    body += row(t);
  }
  box.innerHTML = `<div class="table-wrap"><table class="table table-responsive">
    <thead><tr><th class="td-icon"></th><th>Date</th><th>Category</th><th>Description</th><th>Type</th><th class="num">Amount</th><th class="num">Actions</th></tr></thead>
    <tbody>${body}</tbody></table></div>`;

  // Pagination
  $('#pagination').hidden = false;
  $('#page-info').textContent = `Showing ${start + 1}–${Math.min(start + state.pageSize, filtered.length)} of ${filtered.length}`;
  const nums = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - state.page) <= 1) nums.push(i);
    else if (nums[nums.length - 1] !== '…') nums.push('…');
  }
  $('#pages').innerHTML = `
    <button type="button" class="page-btn" data-page="${state.page - 1}" ${state.page === 1 ? 'disabled' : ''} aria-label="Previous page"><i data-lucide="chevron-left"></i></button>
    ${nums.map((n) => (n === '…' ? '<span class="muted">…</span>' : `<button type="button" class="page-btn ${n === state.page ? 'active' : ''}" data-page="${n}" ${n === state.page ? 'aria-current="page"' : ''}>${n}</button>`)).join('')}
    <button type="button" class="page-btn" data-page="${state.page + 1}" ${state.page === pages ? 'disabled' : ''} aria-label="Next page"><i data-lucide="chevron-right"></i></button>`;
  refreshIcons();
}

function render({ resetPage = false } = {}) {
  if (resetPage) state.page = 1;
  applyFilters();
  renderSummary();
  renderTable();
  writeUrl();
}

function clearFilters() {
  Object.assign(state, { search: '', type: '', category: '', from: '', to: '', sort: 'newest', page: 1 });
  syncControls();
  render();
}

/* ---------- Boot ---------- */
async function main() {
  await initApp('transactions');
  readUrl();
  const page = document.getElementById('page');

  try {
    await fetchTransactions({ force: true });
  } catch (err) {
    renderPageError($('#tx-table'), err.message, () => window.location.reload());
    return;
  }
  syncControls();
  render();

  $('#filters').addEventListener('submit', (e) => e.preventDefault());
  $('#f-search').addEventListener('input', debounce((e) => { state.search = e.target.value; render({ resetPage: true }); }, 200));
  $('#f-type').addEventListener('change', (e) => { state.type = e.target.value; fillCategories(); render({ resetPage: true }); });
  $('#f-category').addEventListener('change', (e) => { state.category = e.target.value; render({ resetPage: true }); });
  $('#f-from').addEventListener('change', (e) => {
    state.from = e.target.value;
    if (state.to && state.from > state.to) { state.to = state.from; $('#f-to').value = state.to; }
    render({ resetPage: true });
  });
  $('#f-to').addEventListener('change', (e) => {
    state.to = e.target.value;
    if (state.from && state.to < state.from) { state.from = state.to; $('#f-from').value = state.from; }
    render({ resetPage: true });
  });
  $('#f-sort').addEventListener('change', (e) => { state.sort = e.target.value; render({ resetPage: true }); });
  $('#f-clear').addEventListener('click', clearFilters);
  $('#page-size').addEventListener('change', (e) => {
    state.pageSize = Number(e.target.value);
    localStorage.setItem('pft-page-size', String(state.pageSize));
    render({ resetPage: true });
  });
  $('#pages').addEventListener('click', (e) => {
    const b = e.target.closest('[data-page]');
    if (!b || b.disabled) return;
    state.page = Number(b.dataset.page);
    renderTable();
    $('#tx-table').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  page.addEventListener('click', (e) => {
    if (e.target.closest('[data-add-tx-page]')) openTransactionModal(null, state.type ? { kind: state.type } : {});
    if (e.target.closest('[data-clear-filters]')) clearFilters();
  });
  bindTransactionActions($('#tx-table'), (id) => getCachedTransactions().find((t) => t.id === id));

  $('#export-csv').addEventListener('click', () => {
    if (!filtered.length) { toast('Nothing to export with the current filters.', 'info'); return; }
    downloadFile(`transactions-${dateKey()}.csv`, transactionsToCSV(filtered));
    toast(`Exported ${filtered.length} transaction${filtered.length === 1 ? '' : 's'}.`);
  });

  onChange('transactions', async ({ remote }) => {
    if (remote) await fetchTransactions({ force: true });
    fillCategories();
    render();
  });
  onChange('settings', () => render());
}

main();
