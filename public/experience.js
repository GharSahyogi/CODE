import { pick, preview } from './compare.js';
import { siteData } from './site-data.js';
import { scene } from './scenes.js';

const dialog = document.querySelector('#preview');
const main = document.querySelector('#main');
let step = 0, professional = false, accepted = null, hours = 4;

function simulate() {
  const screen = main.querySelector('[data-simulator]');
  if (!screen) return;
  const change = accepted === null
    ? '<p>Can Saturday start at 10 am?</p><button data-time="10">Accept 10 am</button><button data-time="9">Keep 9 am</button>'
    : `<p role="status">${accepted==='10'?'Saturday · 10 am':'Saturday · 9 am'}</p><button data-reset>Try again</button>`;
  screen.innerHTML = `<small>Dashboard preview</small>
    ${step===0?`<h3>Babysitter</h3>${scene('babysitting')}
      <button data-duration="4" aria-pressed="${hours===4}">4 hours</button>
      <button data-duration="8" aria-pressed="${hours===8}">8 hours</button>
      <button data-step="1">Choose this plan</button>`:step===1?
    `<h3>Meet your professional</h3>${scene('babysitting')}<p>All four checks complete</p>
     <p>${hours===4?'4 hours':'8 hours'}</p><button data-step="2">Approve</button>`:
    `<button data-role="family" aria-pressed="${!professional}">Family</button><button data-role="pro" aria-pressed="${professional}">Professional</button>
      <h3>Your next visit</h3><p>Babysitter</p>${change}
      <details><summary>${professional?'Payments':'Receipts'}</summary><p>No payments yet.</p></details>
      <details><summary>Safety reports</summary><a href="/help">Help and contact</a></details>
      ${professional?'':'<details><summary>Cancel with notice</summary><label>Notice date<input type="date" data-notice></label><p>7 days’ notice</p><output></output></details>'}`}
    <div class="sim-nav">${['Choose','Approve','Relax'].map((name,i)=>`<button data-step="${i}" aria-pressed="${step===i}">${name}</button>`).join('')}</div>`;
  main.querySelectorAll('.big-steps button').forEach((b,i)=>b.setAttribute('aria-pressed',String(step===i)));
}
main.addEventListener('change',event=>{
  if (!event.target.matches('[data-notice]')) return;
  const date = event.target.valueAsDate;
  if (date) date.setUTCDate(date.getUTCDate()+7);
  event.target.closest('details').querySelector('output').textContent = date?.toLocaleDateString(document.documentElement.lang,{dateStyle:'long',timeZone:'UTC'}) || '';
});
main.addEventListener('click',event=>{
  const button = event.target.closest('button');
  if (!button) return;
  const box = button.closest('.compare');
  if (button.matches('[data-pick]')) {
    const host = box.parentNode;
    box.outerHTML = pick(box,button,siteData());
    host.querySelector(`[data-pick="${button.dataset.pick}"][aria-pressed=true]`)?.focus({preventScroll:true});
  } else if (button.matches('[data-preview]')) {
    dialog.innerHTML = preview(box,siteData());
    const middle = button.getBoundingClientRect();
    dialog.style.transformOrigin = `right ${middle.y+middle.height/2}px`;
    dialog.showModal();
  } else if (button.closest('[data-simulator],.big-steps')) {
    const {role,time,duration,step:next} = button.dataset;
    if (role) professional = role==='pro';
    if (next) step = Number(next);
    if (duration) hours = Number(duration);
    if (time) accepted = time;
    if (button.hasAttribute('data-reset')) accepted = null;
    simulate();
    if (!button.isConnected) main.querySelector('[data-simulator] button[aria-pressed=true]')?.focus({preventScroll:true});
  }
});
dialog.addEventListener('click',event=>{
  if (event.target.closest('[data-action]')) dialog.close();
});
let chapters;
function observeChapters() {
  chapters?.disconnect();
  if (!matchMedia('(min-width: 800px)').matches || !main.querySelector('.big-steps')) return;
  const inset = Math.round(innerHeight * .4);
  chapters = new IntersectionObserver(entries=>{
    for (const entry of entries) if (entry.isIntersecting && !main.querySelector('[data-simulator]:focus-within')) {
      step = Number(entry.target.dataset.step);
      simulate();
    }
  },{rootMargin:`-${inset}px 0px`});
  main.querySelectorAll('.big-steps button').forEach(chapter=>chapters.observe(chapter));
}
window.addEventListener('resize',observeChapters);
export function setupPreview() {
  observeChapters();
  simulate();
}
