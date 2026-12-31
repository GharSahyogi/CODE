import { notYet, openText, planCards, planPromise, plansFor, priceFrom, pricedFirst } from './site-data.js';
import { services } from './services.js';
import { escape } from './components.js';

const serviceIcons = {
  babysitting: 'baby',
  'japa-maid': 'milk',
  cooking: 'cooking-pot',
  'elderly-care': 'heart-handshake'
};

// Illustrative images, cut square from the full pictures in /care. The value is the size in pixels and the description.
const servicePhotos = {
  babysitting: [640, 'Drawing with a child at home'],
  'japa-maid': [640, 'Holding a smiling baby by a window'],
  cooking: [640, 'Cooking vegetables in a home kitchen'],
  'elderly-care': [480, 'Sharing tea and conversation with an older adult']
};

export function servicePhoto(id, {described = true, eager = false} = {}) {
  const [size, alt] = servicePhotos[id];
  return `<span class="bowl-photo"><img src="/care/square-${id}.webp" width="${size}" height="${size}" alt="${described ? alt : ''}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'}></span>`;
}

export const serviceUrl = id => '/services/' + id;
export const serviceIcon = id => `<img src="/icons/${serviceIcons[id]}.svg" width="24" height="24" alt="">`;
// The same icon on a tile of the service's own colour.
export const serviceTile = (id, name = '') => `<span class="service-tile${name && ' ' + name}" data-tint="${id}"></span>`;

// Hindi is often typed without the dots below letters, so बुजुर्ग has to find बुज़ुर्ग.
const plain = text => text.toLocaleLowerCase('en-IN').normalize('NFD').replaceAll('\u093c', '');
export function findServices(query) {
  const term = plain(query.trim());
  return services.filter(service => plain(`${service.name} ${service.summary} ${service.keywords}`).includes(term));
}

// One row for each service: a menu to read down, with the limits next to what is included.
// Pass attributes to make the list filterable; the homepage shows it as it is.
export function serviceRows(heading, attributes = '') {
  return `<div class="catalogue-grid"${attributes}>
    ${services.map(service => `<article class="catalogue-card" data-service="${service.id}">
      ${servicePhoto(service.id)}
      <div class="catalogue-card-head">
        <${heading}><a href="${serviceUrl(service.id)}">${escape(service.name)}</a></${heading}>
        <p>${escape(service.summary)}</p>
      </div>
      <dl class="scope-mini">
        <div><dt>Choose this for</dt><dd>${escape(service.chooseFor)}</dd></div>
        <div><dt>Can include</dt><dd>${escape(service.includes[0])}</dd></div>
        <div><dt>Not included</dt><dd>${escape(service.excludes[0])}</dd></div>
      </dl>
    </article>`).join('')}
  </div>`;
}

export function serviceDirectory(heading = 'h2') {
  const list = `${serviceRows(heading === 'h1' ? 'h2' : 'h3', ' data-service-grid')}
  <p class="empty-state" role="status" data-no-services hidden>No services match your search. Try cooking, childcare or elder care.</p>`;
  if (heading !== 'h1') return `<section class="service-directory-band" id="services"><div class="shell">${list}</div></section>`;

  return `<section class="subpage-hero">
    <div class="shell">
      <nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><span aria-current="page">Services</span></nav>
      <h1>Our services</h1>
      <p class="service-lead">Compare childcare, care after a birth, home cooking and non-medical elder care.</p>
      <form action="/services" class="catalogue-search-bar" role="search" aria-label="Service catalogue" data-catalogue-search>
        <img src="/icons/search.svg" width="20" height="20" alt="">
        <input type="search" name="q" aria-label="Filter services" placeholder="Try cooking or babysitter">
        <button class="btn btn-primary" type="submit">Filter</button>
      </form>
    </div>
  </section>
  <section class="service-directory-band" id="services">
    <div class="shell">${list}</div>
  </section>`;
}

const careGuidelines = {
  babysitting: [
    ['Parent or guardian handover', 'Agree who may drop off or collect the child, the expected return time, and who to contact if plans change.'],
    ['Daily routines', 'Share meal, rest and supervision instructions directly with the babysitter after you agree to connect.'],
    ['Outings and transport', 'Agree any pickup, transport or outings separately before the visit.']
  ],
  'japa-maid': [
    ['Days, rest and cover', 'Agree the days, hours, breaks and weekly day off. A 12-hour day needs proper breaks, and someone else may cover days off.'],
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

export function servicePage(service, site = {}) {
  const plans = plansFor(service, site);
  return `<section class="subpage-hero care-detail-hero">
    <div class="shell">
      <div>
        <nav class="breadcrumb" aria-label="Breadcrumb"><a href="/services">Services</a><span aria-hidden="true">/</span><span aria-current="page">${escape(service.name)}</span></nav>
        <h1>${escape(service.name)}</h1>
        <p class="service-lead">${escape(service.description)}</p>
        ${service.compare ? `<p class="service-compare">${escape(service.compare.text)} <a href="${serviceUrl(service.compare.id)}">See ${escape(services.find(item => item.id === service.compare.id).name.toLowerCase())}</a></p>` : ''}
        ${openText(service, site) ? `<p class="open-areas">${escape(openText(service, site))}</p>` : ''}
        ${plans.length ? `<p class="plan-price">${priceFrom(service, site)}</p>` : ''}
        <a class="btn btn-primary hero-plans" href="#care-plans">${plans.length ? 'See plans' : 'Plans and prices'}</a>
      </div>
      ${servicePhoto(service.id, {eager:true})}
    </div>
  </section>
  <div class="shell service-detail-body">
    <section id="care-plans" class="service-next" aria-labelledby="care-plans-title">
      <h2 id="care-plans-title">Plans and prices</h2>
      ${plans.length ? `${planCards(plans)}<p class="muted">${planPromise}</p>` : notYet(service.name)}
    </section>
    <section id="care-scope" aria-labelledby="care-scope-title">
      <h2 id="care-scope-title">What’s covered</h2>
      <div class="care-scope-grid">
        <article class="scope-card is-included"><h3>Can include</h3><ul>${service.includes.map(duty => `<li>${escape(duty)}</li>`).join('')}</ul></article>
        <article class="scope-card is-excluded"><h3>Outside this service</h3><ul>${service.excludes.map(duty => `<li>${escape(duty)}</li>`).join('')}</ul></article>
      </div>
    </section>
    <section id="care-guidelines" class="side-by-side" aria-labelledby="care-guidelines-title">
      <div><h2 id="care-guidelines-title">What to agree first</h2>
        <p class="muted">${escape(service.prepare)}</p></div>
      <div class="care-guideline-list">
        ${careGuidelines[service.id].map(([title,copy]) => `<details><summary>${title}</summary><p>${copy}</p></details>`).join('')}
      </div>
    </section>
    <section id="care-trust" class="care-trust-panel side-by-side" aria-labelledby="care-trust-title">
      <h2 id="care-trust-title">What to expect from us</h2>
      <div><dl>
        <div><dt>Checks before you meet</dt><dd>Our team sees the professional’s original photo ID, confirms their address, contacts two references and sees a police verification document. Checks can’t guarantee how someone will behave, so meet in person before work begins.</dd></div>
        <div><dt>You approve your professional</dt><dd>We match someone to your days and area. Nothing goes ahead until you both say yes.</dd></div>
        <div><dt>Cancel from your dashboard</dt><dd>You don’t need to call us. Your last day follows the notice shown on your plan.</dd></div>
        <div><dt>Your address stays private</dt><dd>You add it once a visit is booked, and only our team and that professional can see it.</dd></div>
      </dl>
      <nav aria-label="More about GharSahyogi"><a href="/how-it-works">How it works</a><a href="/privacy">Privacy</a><a href="/terms">Service terms</a><a href="/help">Help</a></nav></div>
    </section>
  </div>`;
}

// Every published plan on one page, grouped by service.
export const plansPage = (site = {}) => `<section class="subpage-hero"><div class="shell">
    <nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><span aria-current="page">Plans</span></nav>
    <h1>Plans and prices</h1>
    <p class="service-lead">${planPromise} Cancel from your dashboard at any time.</p>
    <nav class="page-links plan-tabs" aria-label="On this page">${pricedFirst(site).map(service => `<a href="#plans-${service.id}">${serviceTile(service.id)}${escape(service.name)}</a>`).join('')}</nav>
  </div></section>
  <div class="shell plans-page">${pricedFirst(site).map(service => `<section id="plans-${service.id}" aria-labelledby="plans-${service.id}-title">
    <div class="plans-service">${servicePhoto(service.id, {described:false})}<div><h2 id="plans-${service.id}-title">${escape(service.name)}</h2>
      <p>${escape(service.summary)}</p><a href="${serviceUrl(service.id)}">What’s covered<span class="visually-hidden"> by ${escape(service.name)}</span></a></div></div>
    ${plansFor(service, site).length ? planCards(plansFor(service, site)) : notYet(service.name)}
  </section>`).join('')}</div>`;
