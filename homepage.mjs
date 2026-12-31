import { serviceUrl } from './public/catalogue-view.js';
import { escape, own } from './public/components.js';
import { planner } from './public/planner.js';
import { services } from './public/services.js';
import { planPrice, planPromise, planTerms, plansFor, priceFrom, pricedFirst } from './public/site-data.js';

// The picture in each window of the house, in the order they are built: two to a floor.
const windows = [['japa-maid', 'japa-maid', 1000, 1286], ['cooking', 'cooking-stove', 1800, 1400], ['elderly-care', 'companionship-wide', 1413, 1024], ['babysitting', 'babysitting-drawing', 1000, 1286]];

const steps = [
  ['Choose a plan', 'Pick a service, your days and your times. The price is on the plan.', '₹0'],
  ['We find someone', 'Our team looks for a person who serves your area, is free on your days and has passed our checks.', '₹0'],
  ['You approve them', 'See their completed checks, then say yes or ask for someone else.', '₹0'],
  ['Visits start', 'Accept the terms and visits start. Your schedule, payments and receipts are in your dashboard.', 'Your plan price']
];

// Public wording for the checks in public/checks.js: what each one is, and what it leaves open.
const review = [
  ['Photo ID', 'We see the original and match the photo and name to the person.', 'How they work, or how they’ll get on with your family.'],
  ['Home address', 'We confirm where they live now, not only the address on their ID.', 'Whether they move after we’ve checked.'],
  ['Two references', 'We contact both before the first introduction.', 'More than two people’s experience of them.'],
  ['Police verification', 'We see a document issued in the last 12 months.', 'Anything that happened after the date on it.']
];

const questions = [
  ['When do I pay?', `${planPromise} The site never asks for card numbers or a UPI PIN.`],
  ['How do I cancel?', 'Open your dashboard and choose Cancel subscription. You’ll see your last day before you confirm. It follows the notice shown on your plan.'],
  ['What if the professional doesn’t suit us?', 'Say no before you start and we’ll look for someone else. After that, you can ask for a replacement for any visit. It depends on who is available.'],
  ['Can I change a visit?', 'Yes. Ask for a new time from your schedule. Your booked visit stays in place until you accept the new one.'],
  ['Who sees my address?', 'Only our team and your professional, and only while a visit is booked.']
];

// Homes in the distance, with a few lights on. Each is [left, width, floors]; the same ones stand on every page load.
const homes = [[0, 134, 3], [134, 86, 5], [220, 158, 2], [378, 110, 4], [488, 134, 3], [622, 86, 6], [708, 182, 2], [890, 110, 4], [1000, 86, 5], [1086, 158, 3], [1244, 110, 4], [1354, 134, 2], [1488, 132, 4]];
const skyline = () => {
  const lit = [], dark = [], walls = [];
  homes.forEach(([left, width, floors], home) => {
    const top = 220 - floors * 32 - 14;
    walls.push(`M${left} 220V${top}h${width}v${220 - top}z`);
    for (let floor = 0; floor < floors; floor++) for (let x = left + 14, column = 0; x + 12 <= left + width - 10; x += 24, column++) {
      ((home * 7 + floor * 5 + column * 3) % 13 < 2 ? lit : dark).push(`M${x} ${top + 14 + floor * 32}h11v15h-11z`);
    }
  });
  return `<svg class="skyline" viewBox="0 0 1620 220" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path class="skyline-wall" d="${walls.join('')}"/><path class="skyline-dark" d="${dark.join('')}"/><path class="skyline-lit" d="${lit.join('')}"/></svg>`;
};

// What stands on the roof of a home here: a water tank, plant pots and a line of washing.
const rooftop = `<svg class="rooftop" viewBox="0 0 640 92" aria-hidden="true">
  <path class="roof-line" d="M172 38c60 16 150 16 214 0" fill="none"/>
  <path class="roof-shape" d="M170 92V34h5v58zM384 92V34h5v58zM60 92V84h72v8zM66 84V46q0-8 8-8h6v-8h32v8h6q8 0 8 8v38zM470 92l-5-24h34l-5 24zM526 92l-4-18h26l-4 18zM600 92V22h4v70zM586 30h32v3h-32zM590 40h24v3h-24z"/>
  <path class="roof-plant" d="M482 68c-16-6-20-20-18-30 12 4 18 14 18 24 0-14 4-28 16-36 6 16 0 34-14 42zM535 74c-10-4-14-13-12-21 9 3 13 9 13 17 1-9 5-17 13-21 3 11-2 21-12 25z"/>
  <path class="roof-wash" d="M206 46l30 4-2 32-28-3zM250 51l34 1v26l-34-1zM300 52l30-3 2 34-30 1z"/>
</svg>`;

function hero(site) {
  const order = pricedFirst(site);
  return `<section class="hero">
      ${skyline()}
      <div class="shell hero-inner">
        <div class="hero-copy">
          <h1>Regular help at home, one monthly price.</h1>
          <p class="hero-lead">Tell us who you need and when. We find someone we’ve checked, and you approve them before anything starts.</p>
          <form class="hero-search" action="/services" data-home-search>
            <label><span class="hero-label">I need</span>
              <select name="q">${order.map(service => `<option value="${escape(service.name)}" data-id="${service.id}">${escape(service.name)}</option>`).join('')}</select></label>
            <button type="button" class="hero-place" data-choose-area><span class="hero-label">In</span><span class="hero-value" data-home-area>Set your area</span></button>
            <button class="btn btn-primary" type="submit">See plans</button>
          </form>
        </div>
        <nav class="house" aria-label="Services" data-house>
          ${rooftop}
          <div class="house-wall">${windows.map(([id, file, width, height], index) => {
            const service = services.find(item => item.id === id);
            return `<a class="window" href="${serviceUrl(id)}" data-window="${id}">
              <img src="/care/${file}.webp" width="${width}" height="${height}" alt=""${index < 2 ? ' fetchpriority="high"' : ''}>
              <span class="window-name"><strong>${escape(service.name)}</strong><span>${priceFrom(service, site) || 'See what’s covered'}</span></span></a>`;
          }).join('')}</div>
        </nav>
      </div>
    </section>`;
}

// Prices for a single visit, for services that have them.
function oneVisit(site) {
  const service = services.find(item => plansFor(item, site).some(plan => plan.period === 'visit'));
  if (!service) return '';
  const visits = plansFor(service, site).filter(plan => plan.period === 'visit').sort((a, b) => a.price_paise - b.price_paise);
  return `<section class="one-visit">
      ${service.id === 'babysitting' ? '<img src="/care/babysitting-book.webp" width="1800" height="1400" loading="lazy" alt="">' : '<img src="/care/companionship-wide.webp" width="1413" height="1024" loading="lazy" alt="">'}
      <div class="one-visit-copy">
        <h2>Need someone just once?</h2>
        <p>Book a single visit, with no monthly plan.</p>
        <h3>${escape(service.name)}</h3>
        <ul>${visits.slice(0, 5).map(plan => `<li><span>${own(plan.name)}<small>${escape(planTerms(plan))}</small></span><b>${planPrice(plan)}</b></li>`).join('')}</ul>
        <a class="btn btn-primary" href="${serviceUrl(service.id)}#care-plans">See visit prices</a>
      </div>
    </section>`;
}

export function homepage(site = {}) {
  const { business = {} } = site;
  return `<div class="care-home">
    ${hero(site)}

    <section class="shell band" id="services">${planner(site)}</section>

    <section class="steps" id="how-it-works">
      <div class="shell band">
        <img src="/care/elderly-walk.webp" width="1000" height="1286" loading="lazy" alt="">
        <div><h2>You owe nothing until you say yes</h2>
          <p class="home-lead">${planPromise}</p>
          <ol>${steps.map(([title, text, owed]) => `<li><div><h3>${title}</h3><p>${text}</p></div><p class="owed"><small>You owe</small><b>${owed}</b></p></li>`).join('')}</ol></div>
      </div>
    </section>

    ${oneVisit(site)}

    <section class="shell band review">
      <h2>Four checks before you meet</h2>
      <p class="home-lead">Our team completes these before an introduction. You can see when each one was done.</p>
      <table>
        <thead><tr><th scope="col">Check</th><th scope="col">What we do</th><th scope="col">What it can’t tell you</th></tr></thead>
        <tbody>${review.map(([name, does, limit]) => `<tr><th scope="row">${name}</th><td>${does}</td><td><span class="cell-label">What it can’t tell you</span>${limit}</td></tr>`).join('')}</tbody>
      </table>
      <p class="review-advice">No check can guarantee how someone will behave. Meet in person, ask your own questions and be at home for the first visits.</p>
    </section>

    <section class="shell band asks">
      <div><h2>What families ask first</h2>
        <a href="/help">Still not sure? Write to us</a></div>
      <div class="asks-list">${questions.map(([question, answer], index) => `<details name="asks"${index ? '' : ' open'}><summary>${question}</summary><p>${answer}</p></details>`).join('')}</div>
    </section>

    <section class="shell take-part">
      <article class="part-work"><img src="/care/cooking-rotis.webp" width="1000" height="1286" loading="lazy" alt="">
        <div><h2>Looking for work as a cook, babysitter or carer?</h2>
          <p>List your skills, the areas you serve and the days you’re free. You choose which families to work with.</p>
          <button type="button" class="btn btn-secondary" data-action="professional">Create professional account</button></div></article>
      <article class="part-card"><h3>Received a Founding 100 card?</h3>
        <p>Register it to join our first hundred families.</p>
        <a href="/founding-100">See how to register</a></article>
      <article class="survey-invite"><img src="/survey-qr.svg" width="200" height="200" alt="QR code that opens the household survey">
        <div><h3>How do you manage help at home?</h3>
        <p>Scan the code with your phone to answer a short survey. It takes 4 to 5 minutes, and you don’t need an account.</p>
        <a href="/survey">Answer on this device</a></div></article>
    </section>

    <section class="closing">
      <div class="shell"><h2>Let’s find the right person for your home.</h2>
        <div class="actions"><a class="btn btn-primary" href="/plans">Choose a plan</a>${business.phone ? `<a class="btn closing-call" href="tel:${escape(business.phone.replace(/[^\d+]/g, ''))}" data-own>${escape(business.phone)}</a>` : ''}</div></div>
      ${skyline()}
    </section>
  </div>`;
}
