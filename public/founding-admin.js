import {createApiClient} from './api-client.js';
const api=createApiClient();
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function foundingAdmin(workspace) {
  workspace('Founding 100 invitations',`<p>Manage the pre-launch invitation campaign. Benefits are proposed; no card, coupon or membership is activated by a scan.</p><div class="panel"><h2>Invitation batch</h2><p>The 100 unique links are prepared automatically. The create action preserves existing links. Use anonymous survey reference codes to associate invitations with surveyed households.</p><div class="actions"><button data-founding-create>Create 100 invitations</button><button class="secondary" data-founding-export>Download printable QR sheets</button></div><p class="muted">Check the destination domain and test the printed codes on phones before distributing. Exports contain private invitation links; keep them within your team.</p><p role="status" data-founding-notice></p></div><div data-founding-list></div>`);
  await reload();
}
async function reload() {
  const root=document.querySelector('[data-founding-list]');
  if(!root)return;
  root.textContent='Loading invitations…';
  try {
    const data=await api('admin/founding/list',{});
    if(!root.isConnected)return;
    root.innerHTML=`<p>${data.invitations.length} invitations · ${data.invitations.filter(i=>i.family_id).length} enrolled · ${data.invitations.filter(i=>i.first_scan_at).length} opened · Destination: ${escape(data.origin)}</p>`+data.invitations.map(i=>`<details class="panel"><summary>Invitation ${String(i.id).padStart(3,'0')} · ${i.enabled?'Enabled':'Disabled'} · ${i.scan_count} opens</summary><p><a href="${escape(i.url)}" target="_blank" rel="noreferrer">Open invitation preview ↗</a></p><form data-founding-update><input type="hidden" name="id" value="${i.id}"><label>Anonymous household / survey reference<input name="reference" maxlength="100" value="${escape(i.household_reference)}" placeholder="For example, SURVEY-001"></label><label class="check"><input name="enabled" type="checkbox" ${i.enabled?'checked':''}> Invitation enabled</label><p>Member: ${escape(i.member_id || 'Not claimed')} · Locality: ${escape(i.locality || '—')} · Mobile: ${escape(i.mobile || '—')}</p><p>Activation: ${escape(i.activation_status)} · Hamper: ${escape(i.hamper_status)}</p><button>Save invitation</button></form></details>`).join('');
  } catch(error){root.textContent=error.message;}
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-founding-create],[data-founding-export]');
  if(!button)return;
  const notice=document.querySelector('[data-founding-notice]');
  button.disabled=true;
  try {
    if(button.hasAttribute('data-founding-create')) {
      await api('admin/founding/create',{}); notice.textContent='100 invitations are ready. Existing invitation links have been preserved.'; await reload();
    } else {
      notice.textContent='Generating QR sheets…';
      const data=await api('admin/founding/export',{});
      if(!data.invitations.length)throw new Error('Create the invitation batch first.');
      const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><title>GharSahyogi Founding 100 QR sheets</title><style>@page{size:A4;margin:12mm}*{box-sizing:border-box}body{font:12px Arial;color:#123e2d;margin:0}.cover{page-break-after:always;padding:20mm 10mm}h1{font:32px Georgia}.grid{display:grid;grid-template-columns:1fr 1fr;gap:6mm}.invite{border:1px solid #b18a40;padding:5mm;text-align:center;break-inside:avoid;height:126mm}.invite h2{font:22px Georgia;margin:4mm 0}.invite svg{width:64mm;height:64mm;display:block;margin:0 auto}.invite p{margin:2mm}.link{font-size:7px;overflow-wrap:anywhere;color:#526556}.tag{letter-spacing:2px;font-size:10px}</style></head><body><section class="cover"><h1>The Founding 100</h1><p>GharSahyogi · Private invitation QR sheets</p><p>Destination: ${escape(data.origin)}</p><p>Benefits are proposed, subject to final terms. These are invitations, not activated membership cards or redeemable coupons.</p><p>Print at 100% scale. Keep the white border around each code. Test every code on multiple phones against its printed invitation number before distribution. Do not post the complete sheet publicly.</p><p>There are ${data.invitations.length} invitations in this export. Disabled invitations are marked clearly and must not be distributed.</p></section><div class="grid">${data.invitations.map(i=>`<article class="invite"><p class="tag">GHARSAHYOGI</p><h2>The Founding 100</h2><p>Invitation ${String(i.id).padStart(3,'0')}${i.enabled?'':' · DISABLED'}</p>${i.qrSvg}<p>Scan to discover your invitation</p><p>Proposed benefits · No signup or payment</p><p class="link">${escape(i.url)}</p></article>`).join('')}</div></body></html>`;
      const url=URL.createObjectURL(new Blob([html],{type:'text/html'}));
      const link=document.createElement('a');link.href=url;link.download='GharSahyogi-Founding-100-QR-sheets.html';link.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
      notice.textContent='QR sheets downloaded. Open the HTML file and use Print → Save as PDF, or print at 100% scale. Test every code before distributing.';
    }
  }catch(error){if(notice?.isConnected)notice.textContent=error.message;}
  finally{button.disabled=false;}
});
document.addEventListener('submit',async event=>{
  const form=event.target.closest('[data-founding-update]');if(!form)return;
  event.preventDefault();const button=form.querySelector('button');button.disabled=true;
  try {
    await api('admin/founding/update',{id:Number(form.elements.id.value),reference:form.elements.reference.value,enabled:form.elements.enabled.checked});
    await reload();
    const notice=document.querySelector('[data-founding-notice]');if(notice)notice.textContent='Invitation updated.';
  }catch(error){const notice=document.querySelector('[data-founding-notice]');if(notice)notice.textContent=error.message;}
  finally{button.disabled=false;}
});
