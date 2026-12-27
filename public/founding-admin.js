import { createApiClient } from './api-client.js';
import { escape } from './components.js';

const api = createApiClient();
const pageSize = 12;
// Claimed by a family with an account, or added by the team.
const taken = item => Boolean(item.family_id || item.added_name);
const filters = [
  ['all', 'All', () => true],
  ['enrolled', 'Enrolled', taken],
  ['opened', 'Opened', item => Boolean(item.first_scan_at)],
  ['unclaimed', 'Unclaimed', item => !taken(item)],
  ['coupon_active', 'Coupon active', item => !item.family_id && !item.coupon_used_at && Boolean(item.enabled)],
  ['coupon_used', 'Coupon used', item => Boolean(item.coupon_used_at)],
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
      item.address,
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
    const memberSummary = taken(item)
      ? [`<strong>${escape(item.family_name || 'Family')}</strong>`, ...[item.family_email || 'No email', item.mobile, item.locality, item.address].filter(Boolean).map(escape)].join(', ')
      : 'Unclaimed slot';

    return `<article class="invitation-row">
      <div class="entry-header">
        <div class="invitation-actions-row">
          <h2>Invitation ${number}</h2>
          ${item.member_id ? `<span class="status">${escape(item.member_id)}</span>` : ''}
          ${item.added_name && !item.family_id ? '<span class="status" data-status="active">Added by our team</span>' : ''}
          ${couponBadge}
        </div>
        <span class="status" data-status="${item.enabled ? 'active' : 'disabled'}">${item.enabled ? 'Enabled' : 'Disabled'}</span>
      </div>
      <p>${memberSummary}</p>
      <p class="muted">${[item.first_scan_at ? `${item.scan_count} QR opens` : 'Unopened', item.enrolled_at && `registered ${escape(item.enrolled_at)} UTC`, item.coupon_reset_at && `last coupon reset ${escape(item.coupon_reset_at)} UTC`].filter(Boolean).join(', ')}</p>
      <div class="invitation-actions-row">
        <span class="coupon-pill">Code: ${escape(couponCode)}</span>
        <button class="btn btn-secondary" type="button" data-copy-text="${escape(couponCode)}">Copy coupon</button>
        <button class="btn btn-secondary" type="button" data-founding-preview="${item.id}">Preview QR</button>
        <button class="btn btn-secondary" type="button" data-founding-reset="${item.id}" data-confirm="Generate a fresh single-use coupon code for Invitation ${number}? The old code will stop working. If this slot is claimed, the family keeps its membership.">Reset coupon</button>
        ${taken(item) ? `<button class="btn btn-danger" type="button" data-founding-release="${item.id}" data-confirm="${item.family_id
          ? `Release ${escape(item.member_id)} back to unclaimed and generate a new coupon code? The code printed on their card will stop working.`
          : `Remove ${escape(item.family_name)} from ${escape(item.member_id)}? Their details are deleted. The printed card can be given to another family.`}">${item.family_id ? 'Release slot' : 'Remove family'}</button>` : ''}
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
      <h2 id="qr-preview-title">Invitation ${number} (GS-${number})</h2>
      <form method="dialog"><button class="btn btn-ghost">Close</button></form>
    </div>
    <div class="qr-preview-box"><p><strong>Founding 100 private invitation</strong></p>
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

// Adds a family the team has spoken to. The number has to be the one on the card they are given.
function addFamily() {
  const free = queue.invitations.filter(item => item.enabled && !taken(item));
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby', 'add-family-title');
  dialog.innerHTML = `<div class="location-heading"><h2 id="add-family-title">Add a family</h2><form method="dialog"><button class="btn btn-ghost">Close</button></form></div>
    <form data-founding-add-form method="post">
      <label>Number on their printed card<select name="id" required><option value="">Choose a number</option>${free.map(item =>
        `<option value="${item.id}">GS-${String(item.id).padStart(3, '0')}${item.first_scan_at ? ' (QR already opened)' : ''}</option>`).join('')}</select></label>
      <small>Give them this card. If the QR was already opened, check that the card isn’t with another family.</small>
      <label>Family name<input name="name" required maxlength="80" autocomplete="off"></label>
      <label>Mobile number<input name="mobile" type="tel" maxlength="20" autocomplete="off"></label>
      <label>Email<input name="email" type="email" maxlength="254" autocomplete="off"></label>
      <small>Enter at least one of these.</small>
      <label>Sector or locality<input name="locality" required maxlength="100" autocomplete="off" placeholder="Example: Sector 56, Gurugram"></label>
      <label>Full address (optional)<textarea name="address" maxlength="300" rows="2"></textarea></label>
      <label class="consent"><input type="checkbox" name="agreed" required><span>The family agreed to join Founding 100 and to be contacted about it.</span></label>
      <p class="error" role="alert" hidden></p>
      <button class="btn btn-primary" type="submit">Add family</button>
    </form>`;
  document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  dialog.querySelector('[data-founding-add-form]').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector('[type=submit]');
    const error = form.querySelector('.error');
    button.disabled = true;
    error.hidden = true;
    try {
      const { member_id } = await api('admin/founding/add', { ...Object.fromEntries(new FormData(form)), id:Number(form.elements.id.value), agreed:form.elements.agreed.checked });
      const name = form.elements.name.value.trim();
      dialog.close();
      await reload();
      const notice = document.querySelector('[data-founding-notice]');
      if (notice) notice.textContent = `${name} added as ${member_id}.`;
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
      button.disabled = false;
    }
  });
  dialog.showModal();
}

function downloadCsv(invitations) {
  const header = ['Invitation', 'Member ID', 'Family Name', 'Email', 'Mobile', 'Locality', 'Address', 'Added by', 'Coupon Code', 'Coupon Status', 'Physical Card Status', 'Survey Reference', 'Enrolled At'];
  const esc = value => {
    const text = String(value ?? '');
    const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const rows = invitations
    .filter(taken)
    .map(item => [
      String(item.id).padStart(3, '0'),
      item.member_id,
      item.family_name,
      item.family_email,
      item.mobile,
      item.locality,
      item.address,
      item.added_name ? 'Our team' : 'The family',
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
      <button class="btn btn-primary" data-founding-add>Add a family</button>
      <button class="btn btn-secondary" data-founding-export>Download printable QR sheets</button>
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
      if (notice?.isConnected) notice.textContent = `Slot ${String(id).padStart(3, '0')} released. Its code is ${result.invite_coupon}.`;
    } catch (error) {
      if (notice?.isConnected) notice.textContent = error.message;
    } finally {
      releaseBtn.disabled = false;
    }
    return;
  }

  const addBtn = event.target.closest('[data-founding-add]');
  if (addBtn) {
    // A family may have registered since the page was opened, so look again at which numbers are free.
    addBtn.disabled = true;
    await reload();
    addBtn.disabled = false;
    if (addBtn.isConnected) addFamily();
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
    body{font:12px/1.4 "Anek Latin",system-ui,-apple-system,sans-serif;color:#0a2e20;margin:0;background:#fff}
    .cover{page-break-after:always;padding:18mm 12mm;border-radius:18px;background:#ffc629}
    .cover h1{font-size:28px;line-height:1.05;margin:0 0 10px;letter-spacing:-.03em}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:6mm}
    .invite{border:1.5px solid #0a2e20;border-radius:16px;padding:5mm;background:#fff;break-inside:avoid;height:130mm;display:flex;flex-direction:column;justify-content:space-between;text-align:center}
    .top{display:flex;justify-content:space-between;align-items:center;font-size:10.5px;font-weight:700}
    .slot-pill{background:#ffc629;padding:3px 10px;border-radius:999px}
    .invite h2{margin:4px 0 2px;font-size:16px;letter-spacing:-.02em}
    .invite svg{width:54mm;height:54mm;display:block;margin:2mm auto}
    .coupon-box{border:1.5px dashed #0a2e20;border-radius:8px;padding:6px 10px;font-size:11.5px;font-weight:700;letter-spacing:.03em}
    .steps{font-size:10px;color:#4b6057;margin:3px 0}
    .link{font-size:6.8px;color:#4b6057;overflow-wrap:anywhere;margin:0}
  `;
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>GharSahyogi Founding 100 QR Sheets</title><link rel="stylesheet" href="data:text/css,${encodeURIComponent(css)}"></head><body>
    <section class="cover">
      <h1>Founding 100 invitation cards</h1>
      <p><strong>Destination:</strong> ${escape(data.origin)}</p>
      <p>Each card carries a unique private QR code, reserved physical membership ID (GS-001 to GS-100), and single-use invitation coupon code. Print at 100% scale and test before hand-delivery.</p>
    </section>
    <div class="grid">${data.invitations.map(item => {
      const num = String(item.id).padStart(3, '0');
      return `<article class="invite">
        <div class="top"><span>GharSahyogi Founding 100</span><span class="slot-pill">GS-${num}${item.enabled ? '' : ' (disabled)'}</span></div>
        <div><h2>Your household is invited</h2><p class="steps">1. Scan the QR code. 2. Register your family. 3. Enter your invitation code to claim GS-${num}.</p></div>
        ${item.qrSvg}
        <div class="coupon-box">Invitation code: ${escape(item.invite_coupon || '')}</div>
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
