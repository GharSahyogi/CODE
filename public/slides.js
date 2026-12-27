// The photos that open the homepage. The bar above each service fills while its photo shows (homepage.css), and the next
// photo follows when the bar is full. So the stylesheet sets the pace, and nothing advances in a hidden tab, while someone
// uses the search bar, or for people who ask for less movement.
const stillness = matchMedia('(prefers-reduced-motion: reduce)');

function show(opening, id) {
  for (const photo of opening.querySelectorAll('[data-slide]')) photo.toggleAttribute('data-current', photo.dataset.slide === id);
  for (const tab of opening.querySelectorAll('[data-show]')) tab.setAttribute('aria-pressed', String(tab.dataset.show === id));
  opening.querySelector(`option[data-id="${id}"]`).selected = true;
  opening.querySelector('.hero-icon').dataset.tint = id;
}

function play(opening, playing) {
  opening.toggleAttribute('data-playing', playing);
  opening.querySelector('[data-slides-pause]').setAttribute('aria-label', playing ? 'Pause the photos' : 'Play the photos');
}

// Called each time the homepage is drawn.
export function startSlides(main) {
  const opening = main.querySelector('[data-slides]');
  if (opening) play(opening, !stillness.matches);
}

export function setupSlides(main) {
  main.addEventListener('animationend', event => {
    const tab = event.target.closest('[data-show]');
    if (!tab || event.animationName !== 'fill') return;
    const next = tab.nextElementSibling ?? tab.parentElement.querySelector('[data-show]');
    show(tab.closest('[data-slides]'), next.dataset.show);
  });
  // Choosing a service, here or in the search bar, keeps its photo.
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
