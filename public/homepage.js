import { languageLink } from './language.js';
import { serviceUrl } from './catalogue-view.js';
import { setupPlanner } from './planner.js';
import { services } from './services.js';
import { siteData } from './site-data.js';

export const homeNavigation = () => `<a href="/plans">Plans</a><details class="care-menu"><summary>Services<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2.5 4.5 3.5 3.5 3.5-3.5"/></svg></summary><div><a href="/services">All services</a>${services.map(s => `<a href="${serviceUrl(s.id)}">${s.name}</a>`).join('')}</div></details>
  <a href="/how-it-works">How it works</a><a href="/join">Work with us</a><a href="/help">Help</a>${languageLink('btn btn-ghost language-link')}
  <button type="button" class="btn btn-dark" data-action="login">Sign in</button>
  <a class="btn btn-primary" href="/plans">Choose a plan</a>`;

// Straight to the prices for that service. Without this script the form searches the services instead.
function setupSearch(main) {
  main.addEventListener('submit', event => {
    if (!event.target.matches('[data-home-search]')) return;
    event.preventDefault();
    location.href = serviceUrl(event.target.elements.q.selectedOptions[0].dataset.id) + '#care-plans';
  });
}

// Choosing a service in the form leaves the light on in its window and turns the others down.
function setupHouse(main) {
  main.addEventListener('change', event => {
    if (!event.target.matches('[data-home-search] select')) return;
    const { id } = event.target.selectedOptions[0].dataset;
    for (const window of main.querySelectorAll('[data-window]')) window.toggleAttribute('data-on', window.dataset.window === id);
  });
}

export function setupHomepage(main, nav) {
  setupPlanner(main, siteData);
  setupHouse(main);
  setupSearch(main);
  document.addEventListener('click', event => {
    const menu = nav.querySelector('details');
    if (menu && !menu.contains(event.target)) menu.open = false;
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
    if (event.key !== 'Escape') return;
    const menu = nav.querySelector('details[open]');
    if (menu) { menu.open = false; menu.querySelector('summary').focus(); }
    else if (nav.hasAttribute('data-open')) document.querySelector('#toggle-menu').click();
  });
}
