import { createApiClient } from './api-client.js';
import { escape } from './components.js';

const api = createApiClient();
const pageSize = 12;
const filters = [
  ['all', 'All', () => true],
  ['enrolled', 'Enrolled', item => Boolean(item.family_id)],
  ['opened', 'Opened', item => Boolean(item.first_scan_at)],
  ['unclaimed', 'Unclaimed', item => !item.family_id],
  ['coupon_active', 'Coupon Active', item => !item.family_id && !item.coupon_used_at && Boolean(item.enabled)],
  ['coupon_used', 'Coupon Used', item => Boolean(item.coupon_used_at)],
  ['disabled', 'Disabled', item => !item.enabled]
];
const hamperLabels = [
  ['not_scheduled', 'Pending physical print'],
  ['card_printed', 'Physical card printed'],
  ['dispatched', 'Dispatched'],
  ['delivered', 'Delivered']
];

let queue;

function visibleRows() {
  const root = document.querySelector('[data-founding-list]');
  if (!queue || !root) return;
  const query = queue.query.trim().toLocaleLowerCase('en-IN');
  const predicate = filters.find(([id]) => id === queue.filter)[2];
  const items = queue.invitations.filter(item => predicate(item) &&
    [
      String(item.id).padStart(3, '0'),
      item.household_reference,
      item.member_id,
      item.family_name,
      item.family_email,
      item.locality,
      item.mobile,
      item.invite_coupon,
      item.coupon
    ].join(' ').toLocaleLowerCase('en-IN').includes(query));

  queue.page = Math.min(queue.page, Math.max(0, Math.ceil(items.length / pageSize) - 1));
  const start = queue.page * pageSize;

  root.innerHTML = items.slice(start, start + pageSize).map(item => {
    const number = String(item.id).padStart(3, '0');
    const couponCode = item.invite_coupon;
    const couponUsed = Boolean(item.coupon_used_at);
    const couponBadge = item.family_id && !couponUsed
      ? '<span class="status">Slot claimed</span>'
      : !item.enabled && !couponUsed ? '<span class="status">Coupon disabled</span>' : couponUsed
      ? '<span class="status" data-status="used">Coupon used</span>'
      : '<span class="status" data-status="active">Coupon active</span>';
    const memberSummary = item.family_id
      ? `<strong>${escape(item.member_id)}</strong> · ${escape(item.family_name || 'Family')} (${escape(item.family_email || 'No email')}) · ${escape(item.mobile || '')} · ${escape(item.locality || '')}`
      : 'Unclaimed slot';

    return `<article class="invitation-row">
      <div class="entry-header">
        <div class="invitation-actions-row">
          <h2>Invitation ${number}</h2>
          ${item.member_id ? `<span class="status">${escape(item.member_id)}</span>` : ''}
          ${couponBadge}
        </div>
        <span class="status" data-status="${item.enabled ? 'active' : 'disabled'}">${item.enabled ? 'Enabled' : 'Disabled'}</span>
      </div>
      <p>${memberSummary}</p>
      <p class="muted">${item.first_scan_at ? `${item.scan_count} QR opens` : 'Unopened'}${item.enrolled_at ? ` · Registered ${escape(item.enrolled_at)} UTC` : ''}${item.coupon_reset_at ? ` · Last coupon reset ${escape(item.coupon_reset_at)} UTC` : ''}</p>
      <div class="invitation-actions-row">
        <span class="coupon-pill">Code: ${escape(couponCode)}</span>
        <button class="btn btn-secondary" type="button" data-copy-text="${escape(couponCode)}">Copy coupon</button>
        <button class="btn btn-secondary" type="button" data-founding-preview="${item.id}">Preview QR</button>
        <button class="btn btn-secondary" type="button" data-founding-reset="${item.id}" data-confirm="Generate a fresh single-use coupon code for Invitation ${number}? The old code will stop working. If this slot is claimed, the family keeps its membership.">Reset coupon</button>
        ${item.family_id ? `<button class="btn btn-danger" type="button" data-founding-release="${item.id}" data-confirm="Release ${escape(item.member_id)} back to unclaimed and generate a new coupon code?">Release slot</button>` : ''}
      </div>
      <form data-founding-update><input type="hidden" name="id" value="${item.id}">
        <label class="reference-field">Survey reference<input name="reference" maxlength="100" value="${escape(item.household_reference)}" aria-label="Survey reference for invitation ${number}"></label>
        <label class="inline-select">Physical card status<select name="hamper_status">${hamperLabels.map(([val, label]) =>
          `<option value="${val}" ${item.hamper_status === val ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <label class="check"><input name="enabled" type="checkbox" ${item.enabled ? 'checked' : ''}> Enabled</label>
        <button class="btn btn-primary" type="submit">Save changes</button>
        <a class="btn btn-ghost" href="${escape(item.url)}" target="_blank" rel="noreferrer">Open invite</a>
      </form>
    </article>`;
  }).join('') || '<p class="empty-state">No invitations match your filters.</p>';

  document.querySelector('[data-founding-count]').textContent = items.length
    ? `Showing ${start + 1}–${Math.min(start + pageSize, items.length)} of ${items.length} invitations`
    : '0 invitations';
  document.querySelector('[data-founding-page="-1"]').disabled = queue.page === 0;
  document.querySelector('[data-founding-page="1"]').disabled = start + pageSize >= items.length;
  for (const button of document.querySelectorAll('[data-founding-filter]')) {
    button.setAttribute('aria-pressed', String(button.dataset.foundingFilter === queue.filter));
  }
}

async function reload() {
  const root = document.querySelector('[data-founding-list]');
  if (!root) return;
  root.setAttribute('aria-busy', 'true');
  const current = queue;
  const revision = ++current.revision;
  try {
    const data = await api('admin/founding/list', {});
    if (!root.isConnected || current !== queue || revision !== current.revision) return;
    queue.invitations = data.invitations;
    queue.origin = data.origin;
    document.querySelector('[data-founding-metrics]').innerHTML = filters.slice(0, 6).map(([, label, predicate]) =>
      `<div class="invitation-metric-tile"><strong>${data.invitations.filter(predicate).length}</strong><span>${label}</span></div>`).join('');
    document.querySelector('[data-founding-origin]').textContent = `QR destination: ${data.origin}`;
    visibleRows();
  } catch (error) {
    if (root.isConnected && revision === current.revision) root.textContent = error.message;
  } finally {
    if (revision === current.revision) root.removeAttribute('aria-busy');
  }
}

function showQrPreview(item, qrSvg) {
  const number = String(item.id).padStart(3, '0');
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby', 'qr-preview-title');
  dialog.innerHTML = `<div class="qr-preview-layout">
    <div class="location-heading">
      <h2 id="qr-preview-title">Invitation ${number} · GS-${number}</h2>
      <form method="dialog"><button class="btn btn-ghost">Close</button></form>
    </div>
    <div class="qr-preview-box"><p>Private invitation · Founding 100</p>
      ${qrSvg}
      <span class="coupon-pill">Single-use coupon: ${escape(item.invite_coupon || '')}</span>
      <small class="qr-preview-link">${escape(item.url)}</small>
    </div>
    <div class="actions">
      <button type="button" class="btn btn-primary" data-copy-text="${escape(item.url)}">Copy invite link</button>
      <button type="button" class="btn btn-secondary" data-copy-text="${escape(item.invite_coupon || '')}">Copy coupon code</button>
    </div>
  </div>`;
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  dialog.showModal();
}

function downloadCsv(invitations) {
  const header = ['Invitation', 'Member ID', 'Family Name', 'Email', 'Mobile', 'Locality', 'Coupon Code', 'Coupon Status', 'Physical Card Status', 'Survey Reference', 'Enrolled At'];
  const esc = value => {
    const text = String(value ?? '');
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows = invitations
    .filter(item => item.family_id)
    .map(item => [
      String(item.id).padStart(3, '0'),
      item.member_id,
      item.family_name,
      item.family_email,
      item.mobile,
      item.locality,
      item.invite_coupon,
      item.coupon_used_at ? 'Used' : 'Active',
      item.hamper_status,
      item.household_reference,
      item.enrolled_at || ''
    ].map(esc).join(','));
  const csv = [header.map(esc).join(','), ...rows].join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'GharSahyogi-Founding-100-Registrations.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const statusLabels = {confirmed:'Confirmed', proposed:'Proposed', hidden:'Hidden'};
function benefitEditor(item = {}) {
  return `<details class="benefit-edit">
    <summary>${escape(item.title || 'Add a benefit')}<span>${statusLabels[item.status] || 'New'}</span></summary>
    <form data-benefit-form data-id="${item.id || ''}" data-revision="${item.revision || ''}">
      <label>Benefit name<input name="title" required maxlength="80" value="${escape(item.title)}"></label>
      <label>What families will see<textarea name="description" required maxlength="400">${escape(item.description)}</textarea></label>
      <label>Visibility<select name="status">${Object.entries(statusLabels).map(([value,label]) =>
        `<option value="${value}" ${(item.status || 'hidden') === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
      <div class="actions"><button class="btn btn-primary" type="submit">Save benefit</button>
      <span role="alert"></span></div>
    </form>
  </details>`;
}

async function setupBenefits(root) {
  const list = root.querySelector('[data-benefit-list]');
  const notice = root.querySelector('[role=status]');
  root.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target;
    const body = Object.fromEntries(new FormData(form));
    if (form.dataset.id) Object.assign(body, {id:Number(form.dataset.id),revision:Number(form.dataset.revision)});
    const error = form.querySelector('[role=alert]');
    error.textContent = notice.textContent = '';
    if (body.status === 'confirmed' && !window.confirm('Publish this as a confirmed benefit for all Founding 100 families?')) return;
    for (const control of form.elements) control.disabled = true;
    try {
      const {benefit} = await api('admin/founding/benefits/save',body);
      const editor = form.closest('details');
      editor.insertAdjacentHTML('beforebegin',benefitEditor(benefit));
      const updated = editor.previousElementSibling;
      if (body.id) editor.remove();
      else { form.reset(); editor.open = false; }
      updated.querySelector('summary').focus();
      notice.textContent = benefit.title + ' saved as ' + statusLabels[benefit.status].toLowerCase() + '.';
    } catch (failure) { error.textContent = failure.message; }
    finally { for (const control of form.elements) control.disabled = false; }
  });
  try {
    const {benefits} = await api('admin/founding/benefits',{});
    list.innerHTML = benefits.map(benefitEditor).join('') + benefitEditor();
  } catch (error) { list.textContent = error.message; }
}

export async function foundingAdmin(workspace) {
  queue = { query: '', filter: 'all', page: 0, invitations: [], origin: '', revision: 0 };
  workspace('Founding 100 invitations', `
    <p>Manage all 100 private QR invitations, single-use coupon codes, physical GS-001 to GS-100 card tracking, and live family registrations.</p>
    <div class="actions invitation-toolbar-actions">
      <button class="btn btn-primary" data-founding-export>Download printable QR sheets</button>
      <button class="btn btn-secondary" data-founding-csv>Export registrations</button>
      <button class="btn btn-secondary" data-founding-create>Prepare 100 invitations</button>
      <button class="btn btn-ghost" data-action="dashboard">Back to operations overview</button>
    </div>
    <p class="muted" data-founding-origin></p><p role="status" data-founding-notice></p>
    <details class="panel benefit-manager" data-benefit-manager>
      <summary>Manage member benefits</summary>
      <p>Lifetime membership and the numbered card are included for every family. Changes below apply to all invitation and member pages on their next visit.</p>
      <p class="muted">Proposed benefits appear as pending approval. Hidden benefits stay private. Publishing terms does not activate billing or apply discounts.</p>
      <p role="status"></p><div data-benefit-list>Loading benefits…</div>
    </details>
    <div class="invitation-metrics" data-founding-metrics></div>
    <div class="panel">
      <div class="invitation-toolbar">
        <label>Search invitations, families, GS IDs or coupon codes<input type="search" data-founding-search placeholder="Try: 001, GS-014, GS014-, Sector 56, or family name"></label>
        <div class="filter-chips" role="group" aria-label="Invitation status">${filters.map(([id, label]) =>
          `<button class="btn btn-secondary" data-founding-filter="${id}" aria-pressed="${id === 'all'}">${label}</button>`).join('')}</div>
        <p class="muted" role="status" data-founding-count></p>
      </div>
      <div data-founding-list>Loading invitations…</div>
      <div class="actions directory-pagination">
        <button class="btn btn-secondary" data-founding-page="-1" disabled>Previous</button>
        <button class="btn btn-secondary" data-founding-page="1" disabled>Next</button>
      </div>
    </div>`);
  await Promise.all([reload(), setupBenefits(document.querySelector('[data-benefit-manager]'))]);
}

document.addEventListener('input', event => {
  if (!event.target.matches('[data-founding-search]')) return;
  queue.query = event.target.value;
  queue.page = 0;
  visibleRows();
});

document.addEventListener('click', async event => {
  const copy = event.target.closest('[data-copy-text]');
  if (copy) {
    try {
      await navigator.clipboard.writeText(copy.dataset.copyText);
      const original = copy.textContent;
      copy.textContent = 'Copied';
      setTimeout(() => { if (copy.isConnected) copy.textContent = original; }, 1600);
    } catch { /* ignore clipboard failure */ }
    return;
  }

  const filter = event.target.closest('[data-founding-filter]');
  const pagination = event.target.closest('[data-founding-page]');
  if (filter) {
    queue.filter = filter.dataset.foundingFilter;
    queue.page = 0;
    visibleRows();
    return;
  }
  if (pagination) {
    queue.page += Number(pagination.dataset.foundingPage);
    visibleRows();
    const count = document.querySelector('[data-founding-count]');
    count.tabIndex = -1;
    count.focus();
    return;
  }

  const previewBtn = event.target.closest('[data-founding-preview]');
  if (previewBtn) {
    const id = Number(previewBtn.dataset.foundingPreview);
    const notice = document.querySelector('[data-founding-notice]');
    previewBtn.disabled = true;
    try {
      const data = await api('admin/founding/preview', { id });
      const match = data.invitations.find(item => item.id === id);
      if (match) showQrPreview(match, match.qrSvg);
    } catch (error) {
      if (notice?.isConnected) notice.textContent = error.message;
    } finally {
      previewBtn.disabled = false;
    }
    return;
  }

  const resetBtn = event.target.closest('[data-founding-reset]');
  if (resetBtn) {
    if (resetBtn.dataset.confirm && !window.confirm(resetBtn.dataset.confirm)) return;
    const id = Number(resetBtn.dataset.foundingReset);
    const notice = document.querySelector('[data-founding-notice]');
    resetBtn.disabled = true;
    try {
      const result = await api('admin/founding/reset-coupon', { id });
      await reload();
      if (notice?.isConnected) notice.textContent = `Coupon for Invitation ${String(id).padStart(3, '0')} reset to ${result.invite_coupon}.`;
    } catch (error) {
      if (notice?.isConnected) notice.textContent = error.message;
    } finally {
      resetBtn.disabled = false;
    }
    return;
  }

  const releaseBtn = event.target.closest('[data-founding-release]');
  if (releaseBtn) {
    if (releaseBtn.dataset.confirm && !window.confirm(releaseBtn.dataset.confirm)) return;
    const id = Number(releaseBtn.dataset.foundingRelease);
    const notice = document.querySelector('[data-founding-notice]');
    releaseBtn.disabled = true;
    try {
      const result = await api('admin/founding/release', { id });
      await reload();
      if (notice?.isConnected) notice.textContent = `Slot ${String(id).padStart(3, '0')} released. New coupon code: ${result.invite_coupon}.`;
    } catch (error) {
      if (notice?.isConnected) notice.textContent = error.message;
    } finally {
      releaseBtn.disabled = false;
    }
    return;
  }

  const csvBtn = event.target.closest('[data-founding-csv]');
  if (csvBtn) {
    downloadCsv(queue?.invitations || []);
    return;
  }

  const button = event.target.closest('[data-founding-create],[data-founding-export]');
  if (!button) return;
  const notice = document.querySelector('[data-founding-notice]');
  button.disabled = true;
  try {
    if (button.hasAttribute('data-founding-create')) {
      await api('admin/founding/create', {});
      notice.textContent = '100 invitations are ready. Existing links and coupon codes were preserved.';
      await reload();
    } else {
      notice.textContent = 'Generating printable QR sheets…';
      const data = await api('admin/founding/export', {});
      if (!data.invitations.length) throw new Error('Prepare the invitation batch first.');
      downloadSheets(data);
      notice.textContent = 'Printable QR sheets downloaded. Print at 100% scale and test before distributing.';
    }
  } catch (error) {
    if (notice?.isConnected) notice.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

document.addEventListener('submit', async event => {
  const form = event.target.closest('[data-founding-update]');
  if (!form) return;
  event.preventDefault();
  const button = form.querySelector('button[type="submit"]');
  const notice = document.querySelector('[data-founding-notice]');
  button.disabled = true;
  try {
    const id = Number(form.elements.id.value);
    await api('admin/founding/update', {
      id,
      reference: form.elements.reference.value,
      hamper_status: form.elements.hamper_status.value,
      enabled: form.elements.enabled.checked
    });
    await reload();
    if (notice?.isConnected) notice.textContent = `Invitation ${String(id).padStart(3, '0')} saved.`;
    document.querySelector(`[data-founding-update] [name="id"][value="${id}"]`)?.form.elements.reference.focus();
  } catch (error) {
    if (notice?.isConnected) notice.textContent = error.message;
  } finally {
    button.disabled = false;
  }
});

function downloadSheets(data) {
  const css = `
    @page{size:A4;margin:10mm}
    *{box-sizing:border-box}
    body{font:12px/1.4 "Plus Jakarta Sans",Inter,system-ui,-apple-system,sans-serif;color:#141514;margin:0;background:#fff}
    .cover{page-break-after:always;padding:18mm 12mm;border-radius:18px;background:linear-gradient(150deg,#faf5ea,#f2f0f1 56%,#e3f0f8)}
    .cover h1{font-size:26px;margin:0 0 10px;letter-spacing:-.03em}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:6mm}
    .invite{border:1px solid #e6eae8;border-radius:16px;padding:5mm;background:#fff;break-inside:avoid;height:130mm;display:flex;flex-direction:column;justify-content:space-between;text-align:center}
    .top{display:flex;justify-content:space-between;align-items:center;font-size:10px;font-weight:700;color:#5a605e}
    .slot-pill{background:#141514;color:#fafbba;padding:3px 10px;border-radius:999px;font-size:10px}
    .invite h2{margin:4px 0 2px;font-size:15px;letter-spacing:-.02em}
    .invite svg{width:54mm;height:54mm;display:block;margin:2mm auto}
    .coupon-box{background:#e7f6ec;border-radius:999px;padding:6px 10px;font-size:11px;font-weight:700;letter-spacing:.04em}
    .steps{font-size:9.5px;color:#5a605e;margin:3px 0}
    .link{font-size:6.8px;color:#5a605e;overflow-wrap:anywhere;margin:0}
  `;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>GharSahyogi Founding 100 QR Sheets</title><link rel="stylesheet" href="data:text/css,${encodeURIComponent(css)}"></head><body>
    <section class="cover">
      <h1>GharSahyogi Founding 100 Private Invitation Cards</h1>
      <p><strong>Destination:</strong> ${escape(data.origin)}</p>
      <p>Each card carries a unique private QR code, reserved physical membership ID (GS-001 to GS-100), and single-use invitation coupon code. Print at 100% scale and test before hand-delivery.</p>
    </section>
    <div class="grid">${data.invitations.map(item => {
      const num = String(item.id).padStart(3, '0');
      return `<article class="invite">
        <div class="top"><span>GHARSAHYOGI FOUNDING 100</span><span class="slot-pill">GS-${num}${item.enabled ? '' : ' · DISABLED'}</span></div>
        <div><h2>Exclusive Household Invitation</h2><p class="steps">1. Scan QR · 2. Register family · 3. Enter coupon for your physical GS-${num} card</p></div>
        ${item.qrSvg}
        <div class="coupon-box">SINGLE-USE COUPON: ${escape(item.invite_coupon || '')}</div>
        <p class="link">${escape(item.url)}</p>
      </article>`;
    }).join('')}</div></body></html>`;
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'GharSahyogi-Founding-100-QR-sheets.html';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
