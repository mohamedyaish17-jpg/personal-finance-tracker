/**
 * Shared Add / Edit Transaction modal, details view and delete flow.
 * Used on every app page (the "Add transaction" button lives in the shell).
 */
import { createTransaction, updateTransaction, deleteTransaction } from './data.js';
import {
  CATEGORIES, KIND_META, categoryIcon, escapeHtml, openModal, confirmDialog, toast,
  toDateTimeLocal, setButtonLoading, setFieldError, clearFormErrors, getCurrency, refreshIcons,
  formatMoney, formatDateTime, kindBadge, signedAmount, $,
} from './utils.js';

function categoryOptions(kind, selected) {
  const list = [...CATEGORIES[kind]];
  if (selected && !list.includes(selected)) list.unshift(selected); // legacy category from older data
  return list.map((c) => `
    <label class="chip-option">
      <input type="radio" name="category" value="${escapeHtml(c)}" ${c === selected ? 'checked' : ''}>
      <span><i data-lucide="${categoryIcon(c)}"></i>${escapeHtml(c)}</span>
    </label>`).join('');
}

/**
 * Open the add/edit modal.
 * @param {object|null} tx  existing transaction to edit, or null to add
 * @param {object} opts     { kind, category } defaults for a new transaction
 */
export function openTransactionModal(tx = null, opts = {}) {
  const editing = Boolean(tx);
  let kind = tx?.kind || opts.kind || 'expense';
  const category = tx?.category || opts.category || '';
  const when = tx ? new Date(tx.occurred_at) : new Date();

  const body = `
    <form id="tx-form" class="tx-form" novalidate>
      <div class="segmented" role="radiogroup" aria-label="Transaction type">
        ${Object.entries(KIND_META).map(([k, m]) => `
          <label class="seg seg-${k}">
            <input type="radio" name="kind" value="${k}" ${k === kind ? 'checked' : ''}>
            <span><i data-lucide="${m.icon}"></i>${m.label}</span>
          </label>`).join('')}
      </div>

      <div class="field">
        <label for="tx-amount">Amount</label>
        <div class="amount-input">
          <span class="amount-prefix">${escapeHtml(getCurrency())}</span>
          <input id="tx-amount" name="amount" type="text" inputmode="decimal" autocomplete="off"
                 placeholder="0.00" value="${tx ? Number(tx.amount).toFixed(2) : ''}" required>
        </div>
      </div>

      <div class="field">
        <span class="label">Category</span>
        <div class="chip-grid" id="tx-categories">${categoryOptions(kind, category)}</div>
      </div>

      <div class="field">
        <label for="tx-date">Date &amp; time</label>
        <input id="tx-date" name="occurredAt" type="datetime-local" value="${toDateTimeLocal(when)}" required>
      </div>

      <div class="field">
        <label for="tx-note">Note <span class="optional">(optional)</span></label>
        <textarea id="tx-note" name="note" rows="2" maxlength="500" placeholder="e.g. Lunch with team">${escapeHtml(tx?.note || '')}</textarea>
        <div class="field-hint"><span id="note-count">${(tx?.note || '').length}</span>/500</div>
      </div>
    </form>`;

  const footer = `
    <button type="button" class="btn btn-ghost" data-act="cancel">Cancel</button>
    ${editing ? '' : '<button type="button" class="btn btn-secondary" data-act="save-another">Save &amp; add another</button>'}
    <button type="submit" form="tx-form" class="btn btn-primary" data-act="save"><i data-lucide="check"></i>${editing ? 'Save changes' : 'Add transaction'}</button>`;

  const modal = openModal({
    title: editing ? 'Edit transaction' : 'Add transaction',
    icon: editing ? 'pencil' : 'plus-circle',
    body, footer,
  });
  const form = $('#tx-form', modal.el);
  const grid = $('#tx-categories', modal.el);

  form.addEventListener('change', (e) => {
    if (e.target.name === 'kind') {
      kind = e.target.value;
      grid.innerHTML = categoryOptions(kind, '');
      refreshIcons();
      setFieldError(grid, null);
    }
    if (e.target.name === 'category') setFieldError(grid, null);
  });
  form.note.addEventListener('input', () => { $('#note-count', modal.el).textContent = form.note.value.length; });
  modal.el.querySelector('[data-act=cancel]').addEventListener('click', () => modal.close());

  let keepOpen = false;
  modal.el.querySelector('[data-act=save-another]')?.addEventListener('click', () => {
    keepOpen = true;
    form.requestSubmit();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormErrors(form);
    setFieldError(grid, null);
    const input = {
      kind: form.querySelector('[name=kind]:checked')?.value,
      category: form.querySelector('[name=category]:checked')?.value,
      amount: form.amount.value,
      note: form.note.value,
      occurredAt: form.occurredAt.value ? new Date(form.occurredAt.value) : '',
      originalCategory: tx?.category,
    };
    const btn = modal.el.querySelector(keepOpen ? '[data-act=save-another]' : '[data-act=save]');
    const stay = keepOpen;
    keepOpen = false;
    setButtonLoading(btn, true, 'Saving…');
    try {
      if (editing) await updateTransaction(tx.id, input);
      else await createTransaction(input);
      toast(editing ? 'Transaction updated.' : `${KIND_META[input.kind].label} of ${formatMoney(input.amount.replace(/,/g, ''))} added.`);
      if (stay) {
        setButtonLoading(btn, false);
        form.amount.value = '';
        form.note.value = '';
        $('#note-count', modal.el).textContent = '0';
        form.occurredAt.value = toDateTimeLocal(new Date());
        form.amount.focus();
      } else {
        modal.close('saved');
      }
    } catch (err) {
      setButtonLoading(btn, false);
      if (err.fieldErrors) {
        const map = { amount: form.amount, category: grid, note: form.note, occurredAt: form.occurredAt, kind: grid };
        Object.entries(err.fieldErrors).forEach(([k, msg]) => map[k] && setFieldError(map[k], msg));
      } else {
        toast(err.message, 'error');
      }
    }
  });
  return modal;
}

/** Ask for confirmation, then delete. Resolves true if deleted. */
export async function confirmDeleteTransaction(tx) {
  const ok = await confirmDialog({
    title: 'Delete transaction?',
    message: `${tx.category} · ${formatMoney(tx.amount)} on ${formatDateTime(tx.occurred_at)} will be permanently deleted.`,
    confirmText: 'Delete',
    danger: true,
  });
  if (!ok) return false;
  try {
    await deleteTransaction(tx.id);
    toast('Transaction deleted.');
    return true;
  } catch (err) {
    toast(err.message, 'error');
    return false;
  }
}

/** Read-only details view with Edit / Delete actions. */
export function showTransactionDetails(tx) {
  const modal = openModal({
    title: 'Transaction details',
    icon: 'receipt-text',
    size: 'sm',
    body: `
      <div class="tx-detail">
        <div class="tx-detail-hero">
          <span class="cat-icon cat-${escapeHtml(tx.kind)}"><i data-lucide="${categoryIcon(tx.category)}"></i></span>
          <div class="tx-detail-amount">${signedAmount(tx)}</div>
          <div>${kindBadge(tx.kind)}</div>
        </div>
        <dl class="detail-list">
          <div><dt>Category</dt><dd>${escapeHtml(tx.category)}</dd></div>
          <div><dt>Date &amp; time</dt><dd>${escapeHtml(formatDateTime(tx.occurred_at))}</dd></div>
          <div><dt>Month</dt><dd>${escapeHtml(tx.month || '—')}</dd></div>
          <div><dt>Note</dt><dd>${tx.note ? escapeHtml(tx.note) : '<span class="muted">No note</span>'}</dd></div>
          <div><dt>Recorded</dt><dd>${escapeHtml(formatDateTime(tx.created_at))}</dd></div>
        </dl>
      </div>`,
    footer: `
      <button type="button" class="btn btn-danger-ghost" data-act="delete"><i data-lucide="trash-2"></i>Delete</button>
      <button type="button" class="btn btn-primary" data-act="edit"><i data-lucide="pencil"></i>Edit</button>`,
  });
  modal.el.querySelector('[data-act=edit]').addEventListener('click', () => {
    modal.close();
    setTimeout(() => openTransactionModal(tx), 180);
  });
  modal.el.querySelector('[data-act=delete]').addEventListener('click', async () => {
    if (await confirmDeleteTransaction(tx)) modal.close();
  });
}

/** Delegated click handling for rows/cards rendered with data-tx-id + data-action. */
export function bindTransactionActions(root, getTx) {
  root.addEventListener('click', async (e) => {
    const actionEl = e.target.closest('[data-action]');
    const holder = e.target.closest('[data-tx-id]');
    if (!holder || !root.contains(holder)) return;
    const tx = getTx(holder.dataset.txId);
    if (!tx) return;
    const action = actionEl?.dataset.action || 'view';
    e.stopPropagation();
    if (action === 'edit') openTransactionModal(tx);
    else if (action === 'delete') await confirmDeleteTransaction(tx);
    else showTransactionDetails(tx);
  });
  root.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.target.closest('button')) return;
    const holder = e.target.closest('[data-tx-id]');
    if (holder) { const tx = getTx(holder.dataset.txId); if (tx) showTransactionDetails(tx); }
  });
}

