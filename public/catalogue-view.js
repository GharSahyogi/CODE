import { notYet, openText, planPromise, planRows, plansFor, priceFrom, pricedFirst } from './site-data.js';
import { planner } from './planner.js';
import { services } from './services.js';
import { escape } from './components.js';

// Ink drawings, one for each service, in /drawings. The words describe what is drawn.
const drawings = {
  babysitting: 'Stacked wooden blocks and a spinning top',
  'japa-maid': 'A woven cradle with a folded blanket, leaves and a rattle',
  cooking: 'A pot on a brass stove, with bowls of spices and two chillies',
  'elderly-care': 'A park bench with a shawl, a glass of tea and a walking cane'
};
export const drawing = (id, {described = true, eager = false} = {}) =>
  `<img class="drawing" src="/drawings/${id}.svg" width="600" height="600" alt="${described ? drawings[id] : ''}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'}>`;

export const serviceUrl = id => '/services/' + id;

// Hindi is often typed without the dots below letters, so बुजुर्ग has to find बुज़ुर्ग.
const plain = text => text.toLocaleLowerCase('en-IN').normalize('NFD').replaceAll('\u093c', '');
export function findServices(query) {
  const term = plain(query.trim());
  return services.filter(service => plain(`${service.name} ${service.summary} ${service.keywords}`).includes(term));
}

export const serviceDirectory = (site = {}) => `<section class="page-head shell">
      <h1>Our services</h1>
      <p class="lead">Compare childcare, care after a birth, home cooking and non-medical elder care.</p>
      <form action="/services" class="catalogue-search" role="search" aria-label="Service catalogue" data-catalogue-search>
        <img src="/icons/search.svg" width="20" height="20" alt="">
        <input type="search" name="q" aria-label="Filter services" placeholder="Try cooking or babysitter">
        <button class="btn btn-dark" type="submit">Filter</button>
      </form>
  </section>
  <section class="shell catalogue" id="services">
    <div class="catalogue-grid" data-service-grid>${services.map(service => `<article class="catalogue-card" data-service="${service.id}">
      ${drawing(service.id)}
      <div><h2><a href="${serviceUrl(service.id)}">${escape(service.name)}</a></h2>
        <p class="lead">${escape(service.summary)}</p>
        <p class="price-from">${priceFrom(service, site) || 'Prices coming soon'}</p>
        <dl><div><dt>Choose this for</dt><dd>${escape(service.chooseFor)}</dd></div>
          <div><dt>Not included</dt><dd>${escape(service.excludes[0])}</dd></div></dl></div>
    </article>`).join('')}</div>
    <p class="empty-state" role="status" data-no-services hidden>No services match your search. Try cooking, childcare or elder care.</p>
  </section>`;

const careGuidelines = {
  babysitting: [
    ['Parent or guardian handover', 'Agree who may drop off or collect the child, the expected return time, and who to contact if plans change.'],
    ['Daily routines', 'Share meal, rest and supervision instructions directly with the babysitter after you agree to connect.'],
    ['Outings and transport', 'Agree any pickup, transport or outings separately before the visit.']
  ],
  'japa-maid': [
    ['Days, rest and cover', 'Agree the days, hours, breaks and weekly day off. Every day needs proper breaks, and someone else may cover days off.'],
    ['Mother’s care and consent', 'Massage and personal care happen only with the mother’s consent. She can change her mind at any time.'],
    ['Baby’s routine and safety', 'Give clear instructions for feeding, sleep and bathing. Ask your doctor about anything medical.']
  ],
  cooking: [
    ['Ingredients and kitchen access', 'Confirm who supplies groceries and which equipment and kitchen areas the cook can use.'],
    ['Dietary preferences and allergies', 'Discuss ingredients and cross-contact concerns directly before work begins. Agree what the kitchen and cook can support.'],
    ['Meals and cleanup', 'Agree portions, meal times and cleanup of the immediate preparation area.']
  ],
  'elderly-care': [
    ['Non-medical support', 'Agree the everyday tasks and limits before a visit. Nursing, medication administration and emergency response are outside this service.'],
    ['Privacy and dignity', 'Ask the older adult how they’d like personal care to be done, and who they’re comfortable with. It happens in private, and they can say no at any time.'],
    ['Consent and family contact', 'Involve the older adult in agreeing the routine and designate a family member for updates.'],
    ['Changes to the routine', 'Share preferences and agree who the professional should contact if the routine changes.']
  ]
};

const expectations = [
  ['Checks before you meet', 'Our team sees the professional’s original photo ID, confirms their address, contacts two references and sees a police verification document. Checks can’t guarantee how someone will behave, so meet in person before work begins.'],
  ['You approve your professional', 'We match someone to your days and area. Nothing goes ahead until you both say yes.'],
  ['Cancel from your dashboard', 'You don’t need to call us. Your last day follows the notice shown on your plan.'],
  ['Your address stays private', 'You add it once a visit is booked, and only our team and that professional can see it.']
];

export function servicePage(service, site = {}) {
  const plans = plansFor(service, site);
  const list = items => `<ul>${items.map(item => `<li>${escape(item)}</li>`).join('')}</ul>`;
  return `<section class="service-top" data-tint="${service.id}"><div class="shell">
      <nav class="segments" aria-label="Services">${services.map(item => `<a href="${serviceUrl(item.id)}"${item === service ? ' aria-current="page"' : ''}>${escape(item.name)}</a>`).join('')}</nav>
      <div class="page-side"><div>
        <h1>${escape(service.name)}</h1>
        <p class="lead">${escape(service.description)}</p>
        <p class="price-from">${plans.length ? priceFrom(service, site) : 'Prices coming soon'}</p>
        ${openText(service, site) ? `<p class="open-areas">${escape(openText(service, site))}</p>` : ''}
        <a class="btn btn-primary" href="#care-plans">${plans.length ? 'See plans' : 'Plans and prices'}</a>
        ${service.compare ? `<p class="service-compare">${escape(service.compare.text)} <a href="${serviceUrl(service.compare.id)}">See ${escape(services.find(item => item.id === service.compare.id).name.toLowerCase())}</a></p>` : ''}
      </div>${drawing(service.id, {eager:true})}</div>
    </div></section>
  <section class="shell band two-lists" id="care-scope" aria-label="What’s covered">
    <div><h2>Can include</h2>${list(service.includes)}</div>
    <div><h2>Outside this service</h2>${list(service.excludes)}</div>
  </section>
  <div class="shell service-parts">
    <section class="split" id="care-plans"><div><h2>Plans and prices</h2></div>
      <div>${plans.length ? `${planRows(plans)}<p class="muted">${planPromise}</p>` : notYet(service.name)}</div></section>
    <section class="split" id="care-guidelines"><div><h2>What to agree first</h2></div>
      <div><p class="split-text">${escape(service.prepare)}</p>
        ${careGuidelines[service.id].map(([title,copy]) => `<details name="agree"><summary>${title}</summary><p>${copy}</p></details>`).join('')}</div></section>
    <section class="split" id="care-trust"><div><h2>What to expect from us</h2></div>
      <dl class="expect-list">${expectations.map(([title, text]) => `<div><dt>${title}</dt><dd>${text}</dd></div>`).join('')}</dl></section>
  </div>`;
}

// The price builder, then every published plan under its service.
export const plansPage = (site = {}) => `<section class="page-head shell"><h1>Plans and prices</h1>
    <p class="lead">${planPromise} Cancel from your dashboard at any time.</p></section>
  <section class="shell plans-builder"><h2 class="visually-hidden">Build your plan</h2>${planner(site)}</section>
  <section class="shell every-plan"><h2>Every plan</h2>
    ${pricedFirst(site).map(service => `<section class="split" id="plans-${service.id}"><div><h3><a href="${serviceUrl(service.id)}">${escape(service.name)}</a></h3></div>
      <div>${plansFor(service, site).length ? planRows(plansFor(service, site), 'h4') : notYet(service.name)}</div></section>`).join('')}
  </section>`;
