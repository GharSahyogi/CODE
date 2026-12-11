import { createApiClient } from './api-client.js';
import { escape } from './components.js';

const api = createApiClient();
const pageSize = 12;
const filters = [
  ['all','All',() => true],
  ['enrolled','Enrolled',item => Boolean(item.family_id)],
  ['opened','Opened',item => Boolean(item.first_scan_at)],
  ['unclaimed','Unclaimed',item => !item.family_id],
  ['disabled','Disabled',item => !item.enabled]
];
let queue;

function visibleRows() {
  const root = document.querySelector('[data-founding-list]');
  if (!queue || !root) return;
  const query = queue.query.trim().toLocaleLowerCase('en-IN');
  const predicate = filters.find(([id]) => id === queue.filter)[2];
  const items = queue.invitations.filter(item => predicate(item) &&
    [String(item.id).padStart(3,'0'),item.household_reference,item.member_id,item.locality,item.mobile]
      .join(' ').toLocaleLowerCase('en-IN').includes(query));
  queue.page = Math.min(queue.page, Math.max(0,Math.ceil(items.length / pageSize) - 1));
  const start = queue.page * pageSize;
  root.innerHTML = items.slice(start,start+pageSize).map(item => {
    const number = String(item.id).padStart(3,'0');
    return `<article class="invitation-row">
      <div class="entry-header"><h2>Invitation ${number}</h2><span class="status">${item.enabled ? 'Enabled' : 'Disabled'}</span></div>
      <p>${item.family_id ? `Member ${escape(item.member_id)}` : 'Unclaimed'} · ${item.first_scan_at ? `${item.scan_count} opens` : 'Unopened'}${item.locality ? ` · ${escape(item.locality)}` : ''}${item.mobile ? ` · ${escape(item.mobile)}` : ''}</p>
      <p class="muted">Activation: ${escape(item.activation_status)} · Hamper: ${escape(item.hamper_status)}</p>
      <form data-founding-update><input type="hidden" name="id" value="${item.id}">
        <label class="reference-field">Survey reference<input name="reference" maxlength="100" value="${escape(item.household_reference)}" aria-label="Survey reference for invitation ${number}"></label>
        <label class="check"><input name="enabled" type="checkbox" ${item.enabled ? 'checked' : ''}> Enabled</label>
        <button class="btn btn-secondary" type="submit">Save reference and status</button>
        <a href="${escape(item.url)}" target="_blank" rel="noreferrer">Open invitation</a>
      </form>
    </article>`;
  }).join('') || '<p class="empty-state">No invitations match your filters.</p>';
  document.querySelector('[data-founding-count]').textContent = items.length
    ? `Showing ${start + 1}–${Math.min(start+pageSize,items.length)} of ${items.length} invitations` : '0 invitations';
  document.querySelector('[data-founding-page="-1"]').disabled = queue.page === 0;
  document.querySelector('[data-founding-page="1"]').disabled = start + pageSize >= items.length;
  for (const button of document.querySelectorAll('[data-founding-filter]')) {
    button.setAttribute('aria-pressed',String(button.dataset.foundingFilter === queue.filter));
  }
}

async function reload() {
  const root = document.querySelector('[data-founding-list]');
  if (!root) return;
  root.setAttribute('aria-busy','true');
  const current = queue;
  const revision = ++current.revision;
  try {
    const data = await api('admin/founding/list',{});
    if (!root.isConnected || current !== queue || revision !== current.revision) return;
    queue.invitations = data.invitations;
    document.querySelector('[data-founding-metrics]').innerHTML = filters.map(([,label,predicate]) =>
      `<span><strong>${data.invitations.filter(predicate).length}</strong> ${label}</span>`).join('');
    document.querySelector('[data-founding-origin]').textContent = `QR destination: ${data.origin}`;
    visibleRows();
  } catch (error) {
    if (root.isConnected && revision === current.revision) root.textContent = error.message;
  } finally {
    if (revision === current.revision) root.removeAttribute('aria-busy');
  }
}

export async function foundingAdmin(workspace) {
  queue = {query:'',filter:'all',page:0,invitations:[],revision:0};
  workspace('Founding 100 invitations',`
    <p>Manage private invitation links and anonymous household survey references. Benefits remain proposed.</p>
    <div class="actions"><button class="btn btn-secondary" data-founding-create>Prepare 100 invitations</button><button class="btn btn-primary" data-founding-export>Download printable QR sheets</button></div>
    <p class="muted" data-founding-origin></p><p role="status" data-founding-notice></p>
    <div class="invitation-metrics" data-founding-metrics></div>
    <div class="invitation-toolbar">
      <label>Search invitations<input type="search" data-founding-search placeholder="Invitation number, member ID or survey reference"></label>
      <div class="filter-chips" role="group" aria-label="Invitation status">${filters.map(([id,label]) =>
        `<button class="btn btn-secondary" data-founding-filter="${id}" aria-pressed="${id === 'all'}">${label}</button>`).join('')}</div>
      <p role="status" data-founding-count></p>
    </div>
    <div data-founding-list>Loading invitations…</div>
    <div class="actions directory-pagination"><button class="btn btn-secondary" data-founding-page="-1" disabled>Previous</button><button class="btn btn-secondary" data-founding-page="1" disabled>Next</button></div>`);
  await reload();
}

document.addEventListener('input',event => {
  if (!event.target.matches('[data-founding-search]')) return;
  queue.query = event.target.value;
  queue.page = 0;
  visibleRows();
});
document.addEventListener('click',async event => {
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
  const button = event.target.closest('[data-founding-create],[data-founding-export]');
  if (!button) return;
  const notice = document.querySelector('[data-founding-notice]');
  button.disabled = true;
  try {
    if (button.hasAttribute('data-founding-create')) {
      await api('admin/founding/create',{});
      notice.textContent = '100 invitations are ready. Existing links were preserved.';
      await reload();
    } else {
      notice.textContent = 'Generating QR sheets…';
      const data = await api('admin/founding/export',{});
      if (!data.invitations.length) throw new Error('Prepare the invitation batch first.');
      downloadSheets(data);
      notice.textContent = 'QR sheets downloaded. Print at 100% scale and test each code before distributing.';
    }
  } catch (error) {
    if (notice.isConnected) notice.textContent = error.message;
  } finally { button.disabled = false; }
});
document.addEventListener('submit', async event => {
  const form = event.target.closest('[data-founding-update]');
  if (!form) return;
  event.preventDefault();
  const button = form.querySelector('button');
  const notice = document.querySelector('[data-founding-notice]');
  button.disabled = true;
  try {
    const id = Number(form.elements.id.value);
    await api('admin/founding/update',{id,reference:form.elements.reference.value,enabled:form.elements.enabled.checked});
    await reload();
    if (notice.isConnected) notice.textContent = `Invitation ${String(id).padStart(3,'0')} saved.`;
    document.querySelector(`[data-founding-update] [name="id"][value="${id}"]`)?.form.elements.reference.focus();
  } catch (error) {
    if (notice.isConnected) notice.textContent = error.message;
  } finally { button.disabled = false; }
});

function downloadSheets(data) {
  const css = '@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font:12px Arial;color:#123e2d;margin:0}.cover{page-break-after:always;padding:20mm 10mm}.grid{display:grid;grid-template-columns:1fr 1fr;gap:6mm}.invite{border:1px solid #b18a40;padding:5mm;text-align:center;break-inside:avoid;height:126mm}.invite svg{width:64mm;height:64mm;display:block;margin:0 auto}.link{font-size:7px;overflow-wrap:anywhere}';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>Founding 100 QR sheets</title><link rel="stylesheet" href="data:text/css,${encodeURIComponent(css)}"></head><body>
    <section class="cover"><h1>Founding 100 private invitation sheets</h1><p>Destination: ${escape(data.origin)}</p><p>Benefits are proposed. Print at 100% scale and test every QR code. Do not distribute disabled invitations or post these sheets publicly.</p></section>
    <div class="grid">${data.invitations.map(item => `<article class="invite"><h2>GharSahyogi Founding 100</h2>
    <p>Invitation ${String(item.id).padStart(3,'0')}${item.enabled ? '' : ' · DISABLED'}</p>${item.qrSvg}<p>Free enrollment · Proposed benefits</p><p class="link">${escape(item.url)}</p></article>`).join('')}</div></body></html>`;
  const url = URL.createObjectURL(new Blob([html],{type:'text/html'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'GharSahyogi-Founding-100-QR-sheets.html';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),10000);
}
