import { findServices, serviceUrl } from './catalogue-view.js';
import { services } from './services.js';

export const homeNavigation = `<a class="care-nav-link" href="/">Home</a>
  <details class="care-menu"><summary>Services ⌄</summary><div><a href="/services">All Services</a>${services.map(s => `<a href="${serviceUrl(s.id)}">${s.name}</a>`).join('')}</div></details>
  <a class="care-nav-link" href="/how-it-works">How It Works</a><a class="care-nav-link" href="/#testimonials">Care Guides</a>
  <a class="care-nav-link" href="/help">Contact</a><button type="button" class="btn btn-ghost" data-action="login">Sign in</button>
  <button type="button" class="care-book" data-action="family" data-open-request>Request Care</button>`;

export function setupHomepage(main, nav) {
  function clearResults() {
    const results = main.querySelector('#care-results');
    if (results) results.hidden = true;
  }
  function moveSlide(carousel, direction) {
    const photos = [...carousel.querySelectorAll('img')];
    const current = photos.findIndex(photo => !photo.hidden);
    const next = (current + direction + photos.length) % photos.length;
    photos[current].hidden = true;
    photos[next].hidden = false;
    carousel.querySelector('[role=status]').textContent = `Photo ${next + 1} of ${photos.length}. ${photos[next].alt}.`;
  }
  main.addEventListener('input', event => {
    const form = event.target.closest('.care-search');
    if (!form) return;
    const query = event.target.value.trim();
    const results = form.querySelector('ul');
    results.replaceChildren();
    if (!query) { clearResults(); return; }
    for (const service of findServices(query)) {
      const link = document.createElement('a');
      link.href = serviceUrl(service.id);
      link.textContent = service.name;
      const row = document.createElement('li');
      row.append(link);
      results.append(row);
    }
    if (!results.children.length) {
      const row = document.createElement('li');
      row.textContent = 'No matching services';
      results.append(row);
    }
    results.hidden = false;
  });
  main.addEventListener('submit', event => {
    if (!event.target.matches('.care-search')) return;
    const matches = findServices(event.target.elements.q.value);
    if (matches.length === 1) { event.preventDefault(); location.assign(serviceUrl(matches[0].id)); }
  });
  main.addEventListener('click', event => {
    const arrow = event.target.closest('[data-slide]');
    if (arrow) moveSlide(arrow.closest('.care-carousel'), Number(arrow.dataset.slide));
  });
  document.addEventListener('click', event => {
    const menu = nav.querySelector('details');
    if (menu && !menu.contains(event.target)) menu.open = false;
    if (!event.target.closest('.care-search')) clearResults();
  });
  nav.addEventListener('pointerover', event => {
    const menu = event.target.closest('.care-menu');
    if (menu && event.pointerType === 'mouse' && !menu.open && !menu.contains(event.relatedTarget)) {
      menu.open = true;
      menu.dataset.hovered = '';
    }
  });
  nav.addEventListener('click', event => {
    const menu = event.target.closest('summary')?.parentElement;
    if (menu?.hasAttribute('data-hovered') && menu.open && event.detail) {
      event.preventDefault();
      delete menu.dataset.hovered;
    }
  });
  nav.addEventListener('pointerout', event => {
    const menu = event.target.closest('.care-menu');
    if (menu && event.pointerType === 'mouse' && !menu.contains(event.relatedTarget) && !menu.contains(document.activeElement)) menu.open = false;
  });
  document.addEventListener('keydown', event => {
    const carousel = event.target.closest('.care-carousel');
    if (carousel && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      moveSlide(carousel, event.key === 'ArrowRight' ? 1 : -1);
    }
    const form = event.target.closest('.care-search');
    if (form && ['ArrowDown', 'ArrowUp'].includes(event.key)) {
      const links = [...form.querySelectorAll('ul:not([hidden]) a')];
      if (links.length) {
        event.preventDefault();
        const index = links.indexOf(document.activeElement);
        links[index < 0 ? 0 : (index + (event.key === 'ArrowDown' ? 1 : -1) + links.length) % links.length].focus();
      }
    }
    if (event.key !== 'Escape') return;
    if (form) { form.elements.q.focus(); clearResults(); }
    const menu = nav.querySelector('details[open]');
    if (menu) { menu.open = false; menu.querySelector('summary').focus(); }
    else if (nav.hasAttribute('data-open')) document.querySelector('#toggle-menu').click();
  });
  main.addEventListener('focusout', event => {
    const form = event.target.closest('.care-search');
    if (form && !form.contains(event.relatedTarget)) clearResults();
  });
}
