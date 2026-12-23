import { services } from './services.js';
import { escape } from './components.js';

const serviceIcons = {
  babysitting: 'baby',
  nanny: 'users',
  cooking: 'cooking-pot',
  'elderly-care': 'heart-handshake'
};

export const serviceUrl = id => '/services/' + id;
export const serviceIcon = id => `<img src="/icons/${serviceIcons[id]}.svg" width="24" height="24" alt="">`;

export function findServices(query) {
  const term = query.trim().toLocaleLowerCase('en-IN');
  return services.filter(service =>
    `${service.name} ${service.summary} ${service.keywords}`.toLocaleLowerCase('en-IN').includes(term));
}

export function serviceDirectory(heading = 'h2') {
  const serviceHeading = heading === 'h1' ? 'h2' : 'h3';
  const isStandalone = heading === 'h1';
  const cards = `<div class="catalogue-grid" data-service-grid>
    ${services.map(service => `<article class="catalogue-card" data-service="${service.id}">
      <div class="catalogue-card-head">
        <span class="offer-icon" data-service-icon="${service.id}">${serviceIcon(service.id)}</span>
        <${serviceHeading}><a href="${serviceUrl(service.id)}">${escape(service.name)}</a></${serviceHeading}>
        <p>${escape(service.summary)}</p>
      </div>
      <div class="scope-mini">
        <div><strong>Choose this for</strong><p>${escape(service.chooseFor)}</p></div>
        <div><strong>What’s included</strong><p>${escape(service.includes[0])}</p></div>
        <div><strong>Not included</strong><p>${escape(service.excludes[0])}</p></div>
      </div>
      <a class="btn btn-secondary" href="${serviceUrl(service.id)}">About ${escape(service.name.toLowerCase())}</a>
    </article>`).join('')}
  </div>
  <p class="empty-state" role="status" data-no-services hidden>No services match your search.</p>`;

  if (!isStandalone) {
    return `<section class="service-directory-band" id="services"><div class="shell">${cards}</div></section>`;
  }

  return `<section class="subpage-hero">
    <div class="shell">
      <nav class="breadcrumb" aria-label="Breadcrumb"><a href="/">Home</a><span aria-hidden="true">/</span><span aria-current="page">Services</span></nav>
      <h1>Our services</h1>
      <p class="service-lead">Compare childcare, home cooking and non-medical elder care.</p>
      <form action="/services" class="catalogue-search-bar" role="search" aria-label="Service catalogue" data-catalogue-search>
        <img src="/icons/search.svg" width="18" height="18" alt="">
        <input type="search" name="q" aria-label="Filter services" placeholder="Filter services (e.g. cooking, nanny)">
        <button class="btn btn-primary" type="submit">Filter</button>
      </form>
    </div>
  </section>
  <section class="service-directory-band" id="services">
    <div class="shell">${cards}</div>
  </section>`;
}

const careGuidelines = {
  babysitting: [
    ['Parent or guardian handover', 'Agree who may drop off or collect the child, the expected return time, and who to contact if plans change.'],
    ['Daily routines', 'Share meal, rest and supervision instructions directly with the babysitter after you agree to connect.'],
    ['Outings and transport', 'Agree any pickup, transport or outings separately before the visit.']
  ],
  nanny: [
    ['Recurring schedule', 'Agree the days, hours, breaks and notice for changes before recurring care starts.'],
    ['Childcare duties', 'Discuss meals, school routines and supervision. Agree any duties beyond childcare separately.'],
    ['Family handover', 'Choose the parent or guardian who will share instructions and receive updates.']
  ],
  cooking: [
    ['Ingredients and kitchen access', 'Confirm who supplies groceries and which equipment and kitchen areas the cook can use.'],
    ['Dietary preferences and allergies', 'Discuss ingredients and cross-contact concerns directly before work begins. Agree what the kitchen and cook can support.'],
    ['Meals and cleanup', 'Agree portions, meal times and cleanup of the immediate preparation area.']
  ],
  'elderly-care': [
    ['Non-medical support', 'Agree the everyday tasks and limits before a visit. Nursing, medication administration and emergency response are outside this service.'],
    ['Consent and family contact', 'Involve the older adult in agreeing the routine and designate a family member for updates.'],
    ['Changes to the routine', 'Share preferences and agree who the professional should contact if the routine changes.']
  ]
};

export function servicePage(service) {
  return `<section class="subpage-hero care-detail-hero">
    <div class="shell">
      <nav class="breadcrumb" aria-label="Breadcrumb"><a href="/services">Services</a><span aria-hidden="true">/</span><span aria-current="page">${escape(service.name)}</span></nav>
      <div class="service-hero-head"><span class="offer-icon" data-service-icon="${service.id}">${serviceIcon(service.id)}</span><h1>${escape(service.name)}</h1></div>
      <p class="service-lead">${escape(service.description)}</p>
      ${service.compare ? `<p class="service-compare">${escape(service.compare.text)} <a href="${serviceUrl(service.compare.id)}">See ${escape(services.find(item => item.id === service.compare.id).name.toLowerCase())}</a></p>` : ''}
      <nav class="hero-badges" aria-label="On this page">
        <a class="hero-badge-chip" href="#care-scope">Service scope</a>
        <a class="hero-badge-chip" href="#care-guidelines">Care guidelines</a>
        <a class="hero-badge-chip" href="#care-trust">How introductions work</a>
        <a class="hero-badge-chip" href="#care-request">Request care</a>
      </nav>
    </div>
  </section>
  <div class="shell service-detail-body service-detail-grid">
    <div class="care-detail-content">
      <section id="care-scope" aria-labelledby="care-scope-title">
        <h2 id="care-scope-title">Service scope</h2>
        <div class="care-scope-grid">
          <article class="scope-card is-included"><h3>What support can include</h3><ul>${service.includes.map(duty => `<li>${escape(duty)}</li>`).join('')}</ul></article>
          <article class="scope-card is-excluded"><h3>Outside this service</h3><ul>${service.excludes.map(duty => `<li>${escape(duty)}</li>`).join('')}</ul></article>
        </div>
      </section>
      <section id="care-guidelines" aria-labelledby="care-guidelines-title">
        <h2 id="care-guidelines-title">${escape(service.name)} guidelines</h2>
        <p class="muted">${escape(service.prepare)}</p>
        <div class="care-guideline-list">
          ${careGuidelines[service.id].map(([title,copy]) => `<details><summary>${title}</summary><p>${copy}</p></details>`).join('')}
        </div>
      </section>
      <section id="care-trust" class="care-trust-panel" aria-labelledby="care-trust-title">
        <h2 id="care-trust-title">What you can expect from us</h2>
        <dl>
          <div><dt>Team review</dt><dd>Before an introduction, our team sees the professional’s original photo ID, confirms their address, contacts two references and sees a police verification document. Checks can’t guarantee how someone will behave, so meet in person before work begins.</dd></div>
          <div><dt>Your choice to connect</dt><dd>Our team reviews your needs and checks availability. An introduction moves forward after both sides agree.</dd></div>
          <div><dt>Request fees and cancellation</dt><dd>Submitting a request is free. You can cancel it in Activity before you’re connected. Paid bookings and subscriptions are not open yet.</dd></div>
          <div><dt>Privacy</dt><dd>Share your locality, schedule and duties in the request. Keep exact addresses and sensitive details for a later conversation through an agreed channel.</dd></div>
        </dl>
        <nav aria-label="More about GharSahyogi"><a href="/how-it-works">How it works</a><a href="/privacy">Privacy</a><a href="/terms">Service terms</a><a href="/help">Help</a></nav>
      </section>
    </div>
    <aside id="care-request" class="service-next care-request-card">
      <h2>Request an introduction</h2>
      <p>Tell us where and when you need help and which duties matter to you.</p>
      <button class="btn btn-secondary request-area" type="button" data-request-area>Choose your request area</button>
      <button class="btn btn-primary" type="button" data-action="family" data-category="${escape(service.name)}">Request ${escape(service.name.toLowerCase())}</button>
      <small>No payment is collected when you request an introduction.</small>
    </aside>
  </div>`;
}
