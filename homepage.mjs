import { serviceIcon, serviceUrl } from './public/catalogue-view.js';

const offerings = [
  ['babysitting', 'Babysitting', 'Occasional childcare, supervision and playtime around your schedule.'],
  ['nanny', 'Nanny Services', 'Regular childcare built around your child’s daily routines.'],
  ['cooking', 'Everyday Home Cooking', 'Fresh meals prepared at home to suit your tastes and dietary needs.'],
  ['elderly-care', 'Non-Medical Elderly Care', 'Companionship and practical support with everyday routines.'],
  ['nanny', 'Infant & Toddler Care', 'Agree on feeding, rest and play routines with your nanny.'],
  ['cooking', 'Diet & Family Meal Prep', 'Plan lunchboxes, family meals and kitchen prep with your cook.']
];
const highlights = [
  ['4', 'Care categories', 'For the youngest, the oldest and everyone in between.'],
  ['2-way', 'Introductions', 'You and the professional both choose whether to connect.'],
  ['1 team', 'Profile review', 'Our team reviews profiles before making an introduction.'],
  ['₹0', 'Request fee', 'Share your needs and schedule without paying upfront.']
];
const reviewExamples = [
  ['Childcare', 'It helps to talk through nap times and the school run before meeting a nanny.', 0],
  ['Home cooking', 'I can explain who eats early, who packs lunch and how we like our dal.', 1],
  ['Elderly care', 'For my mother, company over a cup of tea matters as much as a walk outside.', 2]
];
const face = i => `<img class="care-face" src="/care/face${i}.webp" alt="" width="36" height="36">`;
const photo = (name,alt) => `<img class="care-photo" src="/care/${name}.webp" alt="${alt}" loading="lazy">`;
const tile = i => `<article class="care-tile flower tile-${i}" data-placeholder="true"><strong>${highlights[i][0]}</strong><b>${highlights[i][1]}</b><p>${highlights[i][2]}</p></article>`;

export function homepage() {
  return `<div class="care-home">
    <section class="care-hero"><div class="care-wrap care-split">
      <div><h1>Trusted Home Care, Right at your doorstep</h1>
        <p>From babysitting and nanny care to home cooking and elderly support, connect with reviewed professionals easily.</p>
        <form class="care-search" action="/services" role="search">
          <img src="/icons/search.svg" width="20" height="20" alt="">
          <input name="q" type="search" aria-label="Search for a service" placeholder="Search for a service" autocomplete="off" aria-controls="care-results">
          <button class="care-pill">Search</button><ul id="care-results" class="suggestions" aria-label="Matching services" hidden></ul>
        </form>
        <div class="care-proof" data-placeholder="true"><span>${[0,1,2,3].map(face).join('')}</span><small>Family ratings<br><b>★ 4.9/5 · Illustrative</b></small></div>
      </div>
      <div class="care-portrait flower"><img class="care-team" src="/care/team.webp" width="990" height="990" fetchpriority="high" alt="Illustration of two GharSahyogi home-care professionals">
        <span class="corner-face">${face(2)}</span>
        <a class="portrait-pill nanny-pill" href="/services/nanny">${face(0)}<span>Nanny care<small>Daily routines</small></span></a>
        <a class="portrait-pill cook-pill" href="/services/cooking">${face(1)}<span>Home cooking<small>Family meals</small></span></a>
      </div>
    </div></section>
    <section class="care-wrap care-section"><div class="split-title"><h2>Trusted by families across your city.</h2><p>We help households find team-reviewed support for childcare, everyday cooking and non-medical companionship. Each introduction starts with consent from both sides.</p></div>
      <div class="care-bento">${tile(0)}${tile(1)}${photo('cooking','A home cook preparing fresh vegetables')}${photo('childcare','Reading a picture book together')}${tile(2)}${tile(3)}</div>
    </section>
    <section class="care-services" id="services"><div class="care-wrap care-section"><h2>How can we help?</h2>
      <div class="offer-grid">${offerings.map(([id,title,description]) => `<article><span class="offer-icon">${serviceIcon(id)}</span><h3>${title}</h3><p>${description}</p><a class="offer-link" href="${serviceUrl(id)}" aria-label="Get started with ${title}">Get Started</a></article>`).join('')}</div>
    </div></section>
    <section id="how-it-works" class="care-wrap care-section feature-grid">
      <div class="care-carousel" aria-label="Care at home photos" aria-roledescription="carousel" tabindex="0">
        ${[['childcare','Reading together at home'],['cooking','Preparing a family meal'],['companionship','Tea and conversation']].map(([name,alt],i)=>`<img src="/care/${name}.webp" alt="${alt}" loading="lazy" ${i?'hidden':''}>`).join('')}
        <button data-slide="-1" aria-label="Previous photo">‹</button><button data-slide="1" aria-label="Next photo">›</button><span class="visually-hidden" role="status"></span>
      </div><div class="reason-panel"><h2>The reasons families count on us</h2><p>Tell us what a typical day looks like at home. We’ll use those details to find a suitable introduction.</p>
        <ul><li>Team-reviewed professional profiles</li><li>Clear duties and expectations</li><li>Mutual consent before every introduction</li><li>Guidance from our care team</li></ul><a class="care-pill" href="/help">Get In Touch</a>
      </div>
    </section>
    <section class="care-wrap care-reviews" id="testimonials"><div class="split-title"><h2>Care from a family’s perspective</h2><p>These examples illustrate common household needs. Verified family reviews will appear here as families share their experiences.</p></div>
      <div class="review-grid">${reviewExamples.map(([type,quote,i])=>`<article data-placeholder="true"><p>“${quote}”</p><div>${face(i)}<span><b>${type} · Example</b><small aria-label="Illustrative five stars">★★★★★</small></span></div></article>`).join('')}</div>
    </section>
    <section class="care-wrap care-banner flower"><h2>Need help today? We’re just a click away.</h2><p>Request childcare, home cooking or elderly care around your family’s routine.</p><button class="care-pill" data-action="family">Book A Service Now</button></section>
  </div>`;
}
