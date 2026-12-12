import { serviceIcon, serviceUrl } from './public/catalogue-view.js';

const offerings = [
  ['babysitting', 'Babysitting', 'Occasional childcare, supervision and playtime around your schedule.', 'Explore Babysitting'],
  ['nanny', 'Nanny Services', 'Regular childcare built around your child’s daily routines.', 'Explore Nanny Care'],
  ['cooking', 'Everyday Home Cooking', 'Fresh meals prepared at home to suit your tastes and dietary needs.', 'Explore Cooking'],
  ['elderly-care', 'Non-Medical Elderly Care', 'Companionship and practical support with everyday routines.', 'Explore Elderly Care'],
  ['nanny', 'Infant & Toddler Care', 'Agree on feeding, rest and play routines with your nanny.', 'View Infant Scope'],
  ['cooking', 'Diet & Family Meal Prep', 'Plan lunchboxes, family meals and kitchen prep with your cook.', 'View Meal Prep']
];
const highlights = [
  ['4', 'Core care services', 'Babysitting, nanny care, home cooking, and non-medical elderly care.'],
  ['100', 'Founding 100 cohort', 'Invited households receive physical cards numbered GS-001 to GS-100.'],
  ['2-way', 'Mutual consent', 'Our team reviews profiles, and both sides confirm before connecting.'],
  ['₹0', 'Request fee', 'Share your needs and preferred schedule without paying upfront.']
];
const householdGuides = [
  ['Babysitting & Nanny', 'Share nap schedules, school pickup limits, and age-appropriate routines before we suggest an introduction.', 0],
  ['Home Cooking', 'Note household size, meal count, cuisine preferences, and dietary needs so expectations stay clear from day one.', 1],
  ['Non-Medical Elderly Care', 'Describe daily companionship hours, preferred languages, and your designated family contact.', 2]
];

const face = i => `<img class="care-face" src="/care/face${i}.webp" alt="" width="36" height="36">`;
const photo = (name, alt) => `<img class="care-photo" src="/care/${name}.webp" alt="${alt}" loading="lazy">`;
const tile = i => `<article class="care-tile flower tile-${i}"><strong>${highlights[i][0]}</strong><b>${highlights[i][1]}</b><p>${highlights[i][2]}</p></article>`;

export function homepage() {
  return `<div class="care-home">
    <section class="care-hero"><div class="care-wrap care-split">
      <div><h1>Trusted Home Care, Right at your doorstep</h1>
        <p>From babysitting and nanny care to everyday cooking and non-medical elderly support. Connect with team-reviewed professionals through mutual consent.</p>
        <form class="care-search" action="/services" role="search">
          <img src="/icons/search.svg" width="20" height="20" alt="">
          <input name="q" type="search" aria-label="Search for a service" placeholder="Search for a service" autocomplete="off" aria-controls="care-results">
          <button class="care-pill" type="submit">Search</button><ul id="care-results" class="suggestions" aria-label="Matching services" hidden></ul>
        </form>
        <div class="care-proof"><span>${[0, 1, 2, 3].map(face).join('')}</span><small>Founding 100 launch cohort<br><b>Team-reviewed profiles · Mutual consent</b></small></div>
      </div>
      <div class="care-portrait flower"><img class="care-team" src="/care/team.webp" width="990" height="990" fetchpriority="high" alt="Illustrative portrait of two home-care professionals">
        <span class="corner-face">${face(2)}</span>
        <a class="portrait-pill nanny-pill" href="/services/nanny">${face(0)}<span>Nanny care<small>Daily routines</small></span></a>
        <a class="portrait-pill cook-pill" href="/services/cooking">${face(1)}<span>Home cooking<small>Family meals</small></span></a>
      </div>
    </div></section>
    <section class="care-wrap care-section"><div class="split-title"><h2>Built around real household trust.</h2><p>Every request starts with clear scope, locality matching, and team-reviewed profiles. Both your family and the professional confirm before connecting.</p></div>
      <div class="care-bento">${tile(0)}${tile(1)}${photo('cooking', 'A home cook preparing fresh vegetables')}${photo('childcare', 'Reading a picture book together')}${tile(2)}${tile(3)}</div>
    </section>
    <section class="care-services" id="services"><div class="care-wrap care-section"><h2>How can we help at home?</h2>
      <div class="offer-grid">${offerings.map(([id, title, description, cta]) => `<article><span class="offer-icon">${serviceIcon(id)}</span><h3>${title}</h3><p>${description}</p><a class="offer-link" href="${serviceUrl(id)}">${cta}</a></article>`).join('')}</div>
    </div></section>
    <section id="how-it-works" class="care-wrap care-section feature-grid">
      <div class="care-carousel" aria-label="Care at home photos" aria-roledescription="carousel" tabindex="0">
        ${[['childcare', 'Reading together at home'], ['cooking', 'Preparing a family meal'], ['companionship', 'Tea and conversation']].map(([name, alt], i) => `<img src="/care/${name}.webp" alt="${alt}" loading="lazy" ${i ? 'hidden' : ''}>`).join('')}
        <button type="button" data-slide="-1" aria-label="Previous photo">‹</button><button type="button" data-slide="1" aria-label="Next photo">›</button><span class="visually-hidden" role="status"></span>
      </div><div class="reason-panel"><h2>How we arrange introductions</h2><p>Tell us what a typical day looks like at home. We use those details to arrange a suitable, consent-first introduction.</p>
        <ul><li>Team-reviewed professional profiles</li><li>Clear duties and scope agreed upfront</li><li>Mutual consent before every introduction</li></ul><a class="care-pill" href="/how-it-works">See How Introductions Work</a>
      </div>
    </section>
    <section class="care-wrap care-reviews" id="testimonials"><div class="split-title"><h2>Planning care around your household</h2><p>Here is what families share with our team when requesting support across childcare, cooking, and senior companionship.</p></div>
      <div class="review-grid">${householdGuides.map(([type, note, i]) => `<article><p>${note}</p><div>${face(i)}<span><b>${type}</b></span></div></article>`).join('')}</div>
    </section>
    <section class="care-wrap care-banner flower"><h2>Need help today? Request care in minutes.</h2><p>Choose your service, share your locality and hours, and review matching introductions with zero upfront fee.</p><div class="care-banner-actions"><button type="button" class="care-pill" data-action="family" data-open-request>Request care</button><a class="btn btn-secondary" href="/services">Compare All Services</a></div></section>
  </div>`;
}
