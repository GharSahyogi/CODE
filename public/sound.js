// Small wooden sounds when something is pressed or chosen, made by ruido.js. They can be turned off in the menu, and the
// choice is remembered on this device. The team's pages stay silent. ruido.js is fetched at the first press, not before.
const key = 'sound';
const isOn = () => { try { return localStorage.getItem(key) !== 'off'; } catch { return true; } };
let ready;
const load = () => ready ??= new Promise((resolve, reject) => {
  const script = document.createElement('script');
  script.src = '/ruido.js';
  script.onload = () => {
    const { ruido } = window;
    ruido.setTheme(ruido.wood);
    ruido.setVolume(.5);
    resolve(ruido);
  };
  script.onerror = reject;
  document.head.append(script);
});

export async function play(name) {
  if (!isOn() || document.body.classList.contains('operations-mode')) return;
  // A page is still worth using without its sounds.
  try { const ruido = await load(); await ruido.unlock(); ruido.play(name, { emphasis:'subtle' }); } catch { /* Silence. */ }
}

export const soundButton = () => `<button type="button" class="btn btn-ghost icon-control sound-toggle" data-sound aria-pressed="${isOn()}" aria-label="Sounds"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500Z"/><path data-on d="M15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11"/><path data-off d="M16 9.500l5 5M21 9.500l-5 5"/></svg></button>`;

export function setupSound() {
  document.addEventListener('click', event => {
    const toggle = event.target.closest('[data-sound]');
    if (toggle) {
      const on = !isOn();
      try { localStorage.setItem(key, on ? 'on' : 'off'); } catch { /* Private windows may refuse. */ }
      for (const button of document.querySelectorAll('[data-sound]')) button.setAttribute('aria-pressed', String(on));
      if (on) void play('toggle');
      else ready?.then(ruido => ruido.stopAll(), () => {});
      return;
    }
    const pressed = event.target.closest('button, a[href], summary');
    if (pressed && !pressed.disabled) void play(pressed.localName === 'summary' ? 'open' : 'tap');
  });
  document.addEventListener('change', event => { if (event.target.matches('[type=radio], [type=checkbox], select')) void play('select'); });
}
