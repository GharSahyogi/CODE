const stillness = matchMedia('(prefers-reduced-motion: reduce)');

function show(opening, id) {
  for (const drawing of opening.querySelectorAll('[data-slide]')) drawing.toggleAttribute('data-current', drawing.dataset.slide === id);
  for (const tab of opening.querySelectorAll('[data-show]')) tab.setAttribute('aria-pressed', String(tab.dataset.show === id));
  opening.querySelector(`option[data-id="${id}"]`).selected = true;
  opening.querySelector('[data-starting]').textContent = opening.querySelector(`[data-show="${id}"]`).dataset.price;
  opening.querySelector('.hero-icon').dataset.tint = id;
}

function play(opening, playing) {
  opening.toggleAttribute('data-playing', playing);
  opening.querySelector('[data-slides-pause]').setAttribute('aria-label', playing ? 'Pause illustrations' : 'Play illustrations');
}

// Called each time the homepage is drawn.
export function startSlides(main) {
  const opening = main.querySelector('[data-slides]');
  if (opening) play(opening, !stillness.matches);
}

export function setupSlides(main) {
  stillness.addEventListener('change',()=>startSlides(main));
  main.addEventListener('animationiteration', event => {
    const tab = event.target.closest('[data-slides]')?.querySelector('[data-show][aria-pressed=true]');
    if (!tab || event.animationName !== 'fill') return;
    const next = tab.nextElementSibling ?? tab.parentElement.querySelector('[data-show]');
    show(tab.closest('[data-slides]'), next.dataset.show);
  });
  // Choosing a service, here or in the search bar, pauses rotation.
  main.addEventListener('click', event => {
    const opening = event.target.closest('[data-slides]');
    const tab = event.target.closest('[data-show]');
    if (tab) { show(opening, tab.dataset.show); play(opening, false); }
    if (event.target.closest('[data-slides-pause]')) play(opening, !opening.hasAttribute('data-playing'));
  });
  main.addEventListener('change', event => {
    const opening = event.target.closest('[data-slides]');
    if (!opening) return;
    show(opening, event.target.selectedOptions[0].dataset.id);
    play(opening, false);
  });
}
