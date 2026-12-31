import { play, unlock } from './ruido/index.js';

const toggle = document.createElement('button');
toggle.className = 'sound';
toggle.type = 'button';
const brand = document.querySelector('.header-row .wordmark');
brand?.after(toggle);
let on = false;
try { on = localStorage.getItem('gs-sound')==='on'; } catch {}
function update() {
  toggle.setAttribute('aria-pressed',String(on));
  toggle.innerHTML = `<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9H7L13 4V20L7 15H3Z M17 8Q21 12 17 16 ${on?'':'M3 3L21 21'}"/></svg><span>${on?'Sound on':'Sound off'}</span>`;
}
update();
document.addEventListener('click',event=>{
  const el = event.target.closest('button,summary,select,input[type=radio],input[type=checkbox]');
  if (!el) return;
  if (el===toggle) {
    on = !on;
    try { localStorage.setItem('gs-sound',String(on)); } catch {}
    update();
  }
  if (!on) return;
  if (!window.AudioContext) return;
  unlock();
  const cue = el.matches('[data-time],[data-preview]')?'success':el.matches('summary,[data-action=login],[data-choose-area],.menu-toggle')?'open':
    el.matches('[data-pick],[data-show],input,select,[data-duration]')?'select':'tap';
  play(cue,{emphasis:'subtle'});
},true);
