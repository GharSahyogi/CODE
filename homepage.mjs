import { serviceTile, serviceUrl } from './public/catalogue-view.js';
import { escape, own } from './public/components.js';
import { planner, servicePictures } from './public/planner.js';
import { services } from './public/services.js';
import { planPrice, planPromise, plansFor, priceFrom, pricedFirst } from './public/site-data.js';

const arrow = '<svg class="arrow" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h12M10 4l5 5-5 5"/></svg>';
// The same scenes, wide enough to fill a banner. The nanny is a cut-out, so one picture suits both.
const widePictures = {...servicePictures, babysitting:['childcare-wide', 1073, 1024], cooking:['cooking-wide', 1409, 1024], 'elderly-care':['companionship-wide', 1413, 1024]};
// Decorative: the words beside each photo say the same thing.
const picture = (id, {wide = false, eager = false} = {}) => {
  const [file, width, height] = (wide ? widePictures : servicePictures)[id];
  return `<img src="/care/${file}.webp" width="${width}" height="${height}" alt=""${eager ? ' fetchpriority="high"' : ' loading="lazy"'}>`;
};
const tag = text => `<p class="home-tag">${text}</p>`;

const steps = [
  ['Choose', 'Pick a service, your days and your times. The price is on the plan.'],
  ['Approve', 'We find someone who has passed our checks. You say yes, or ask for someone else.'],
  ['Relax', 'Accept the terms and visits start. Your schedule, payments and receipts are in your dashboard.']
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

const features = ['See every visit in your schedule', 'Ask for a new visit time', 'Keep payments and receipts together', 'Cancel without calling us'];

function hero(site) {
  const order = pricedFirst(site);
  const priced = order.find(service => priceFrom(service, site));
  return `<section class="hero" data-slides>
      <div class="hero-photos">${order.map((service, index) => `<div data-slide="${service.id}"${index ? '' : ' data-current'}>${picture(service.id, {wide:true, eager:!index})}</div>`).join('')}</div>
      <div class="hero-inner">
        ${priced ? `<a class="hero-offer" href="${serviceUrl(priced.id)}">${serviceTile(priced.id)}<strong>${escape(priced.name)}</strong> <span>${priceFrom(priced, site)}</span>${arrow}</a>` : ''}
        <h1>Regular help at home, <span class="hero-mark">one monthly price.</span></h1>
        <p class="hero-lead">Tell us who you need and when. We find someone we’ve checked, and you approve them before anything starts.</p>
        <form class="hero-search" action="/services" data-home-search>
          <label>${serviceTile(order[0].id, 'hero-icon')}<span class="hero-label">I need</span>
            <select name="q">${order.map(service => `<option value="${escape(service.name)}" data-id="${service.id}">${escape(service.name)}</option>`).join('')}</select></label>
          <button type="button" class="hero-place" data-choose-area><span class="hero-label">In</span><span class="hero-value" data-home-area>Set your area</span></button>
          <button class="btn btn-primary" type="submit">See plans${arrow}</button>
        </form>
        <div class="hero-tabs">
          <button type="button" class="hero-pause" data-slides-pause aria-label="Play the photos"><svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path class="is-pause" d="M4 3h3v10H4zM9 3h3v10H9z"/><path class="is-play" d="M5 3l8 5-8 5z"/></svg></button>
          ${order.map((service, index) => `<button type="button" data-show="${service.id}" aria-pressed="${!index}">${serviceTile(service.id)}<span>${escape(service.name)}</span></button>`).join('')}
        </div>
      </div>
    </section>`;
}

// Prices for a single visit, for services that have them.
function oneVisit(site) {
  const service = services.find(item => plansFor(item, site).some(plan => plan.period === 'visit'));
  if (!service) return '';
  const visits = plansFor(service, site).filter(plan => plan.period === 'visit').sort((a, b) => a.price_paise - b.price_paise);
  return `<section class="home-panel one-visit">
      ${picture(service.id, {wide:true})}
      <div class="one-visit-prices"><p><strong>${escape(service.name)}</strong></p>
        <ul>${visits.slice(0, 5).map(plan => `<li>${own(plan.name)}<b>${planPrice(plan)}</b></li>`).join('')}</ul></div>
      <div class="one-visit-copy">
        <p class="one-visit-tag">One-time visits</p>
        <h2>Need someone <span>just once?</span></h2>
        <p>Book a single visit, with no monthly plan.</p>
        <a class="btn btn-primary" href="${serviceUrl(service.id)}#care-plans">See visit prices${arrow}</a>
      </div>
    </section>`;
}

export function homepage(site = {}) {
  const { business = {} } = site;
  return `<div class="care-home">
    ${hero(site)}

    <nav class="shell service-row" aria-label="Services">${services.map(service => `<a href="${serviceUrl(service.id)}">${serviceTile(service.id)}${escape(service.name)}</a>`).join('')}</nav>

    <section class="shell band" id="services">
      ${tag('Our services')}
      <h2>Four kinds of help <span class="swoosh">for your home</span></h2>
      <p class="home-lead">Each one is a separate plan, so you only pay for what you need.</p>
      <div class="service-cards">${services.map(service => `<a href="${serviceUrl(service.id)}" data-tint="${service.id}" data-service-photo="${service.id}">
        ${picture(service.id)}
        ${serviceTile(service.id)}
        <span class="service-card-glass"><span class="service-card-text"><strong>${escape(service.name)}</strong>
          <span>${escape(service.summary)}</span>
          <small>${escape(service.chooseFor)}</small></span>
        <span class="service-card-foot"><b>${priceFrom(service, site) || 'See what’s covered'}</b><i>${arrow}</i></span></span>
      </a>`).join('')}</div>
    </section>

    ${oneVisit(site)}

    <section class="shell band how" id="how-it-works">
      <div class="how-copy">
        ${tag('How it works')}
        <h2>Help at home, <span class="swoosh">in three steps</span></h2>
        <ol class="big-steps">${steps.map(([title, text]) => `<li><h3>${title}</h3><p>${text}</p></li>`).join('')}</ol>
      </div>
      <div class="how-phone"><div class="handset">${planner(site)}</div></div>
    </section>

    <section class="home-panel review">
      <div class="review-copy">
        ${tag('Our checks')}
        <h2>Four checks, <span class="swoosh">before you meet</span></h2>
        <p>Our team completes these before an introduction. You can see when each one was done.</p>
        <p class="review-advice">No check can guarantee how someone will behave. Meet in person, ask your own questions and be at home for the first visits.</p>
      </div>
      <dl class="review-list">${review.map(([name, does, limit]) => `<div><dt>${name}</dt><dd>${does}</dd><dd class="review-limit"><span>What it can’t tell you</span>${limit}</dd></div>`).join('')}</dl>
    </section>

    <section class="shell band">
      <div class="home-heading"><div>${tag('Why choose us')}
        <h2>No surprises, <span class="swoosh">start to finish</span></h2></div>
        <p>You see the price, the person and the way out before you agree to anything.</p></div>
      <div class="bento">
        <article class="bento-photo">${picture('babysitting')}<div><h3>You approve your professional</h3>
          <p>See their completed checks first, then say yes or ask for someone else.</p></div></article>
        <article class="bento-price"><div><h3>The price is on the plan</h3>
          <p>You see the price, the visits and the notice before you choose.</p></div>
          <dl class="slip"><div><dt>Price</dt><dd>Shown first</dd></div><div><dt>Visits</dt><dd>On the plan</dd></div><div><dt>Until you approve someone</dt><dd>₹0</dd></div></dl></article>
        <article class="bento-plain"><h3>Cancel from your dashboard</h3>
          <p>You don’t need to call us. You see your last day before you confirm.</p></article>
        <article class="bento-bright"><h3>Ask for a replacement</h3>
          <p>If a visit isn’t working, ask for someone else. It depends on who is available.</p></article>
      </div>
    </section>

    <section class="shell band asks" aria-labelledby="asks-title">
      <div class="asks-heading">${tag('Questions')}
        <h2 id="asks-title">What families <span class="swoosh">ask first</span></h2></div>
      <div class="asks-list">${questions.map(([question, answer], index) => `<div class="ask">
        <button type="button" data-ask aria-expanded="${!index}" aria-controls="ask-${index}">${question}${arrow}</button>
        <div class="ask-answer" id="ask-${index}"${index ? ' hidden' : ''}><p class="ask-said" aria-hidden="true">${question}</p><p class="ask-reply">${answer}</p></div>
      </div>`).join('')}</div>
      <div class="asks-frame"><p><img src="/brand-mark.svg" width="28" height="28" alt=""><strong>GharSahyogi</strong></p><a href="/help">Still not sure? Write to us</a></div>
    </section>

    <section class="shell band take-part">
      <div class="home-heading"><div>${tag('Get involved')}
        <h2>Work with us, <span class="swoosh">or help us plan</span></h2></div>
        <p>For cooks, nannies and carers, and for families who want a say in what we offer.</p></div>
      <div class="part-cards">
        <article><div class="part-art part-badge"><div><span>GharSahyogi</span><img src="/care/bowl-nanny.webp" width="430" height="430" loading="lazy" alt=""><strong>This could be you</strong></div></div>
          <h3>Looking for work as a cook, nanny or carer?</h3>
          <p>List your skills, the areas you serve and the days you’re free. You choose which families to work with.</p>
          <button type="button" class="part-link" data-action="professional">Create professional account<i>${arrow}</i></button></article>
        <article><div class="part-art part-card"><div><span>Founding 100</span><img src="/brand-mark.svg" width="44" height="44" alt=""></div></div>
          <h3>Received a Founding 100 card?</h3>
          <p>Register it to join our first hundred families.</p>
          <a class="part-link" href="/founding-100">See how to register<i>${arrow}</i></a></article>
        <article class="survey-invite"><div class="part-art part-code"><img src="/survey-qr.svg" width="200" height="200" alt="QR code that opens the household survey"></div>
          <h3>How do you manage help at home?</h3>
          <p>Scan the code with your phone to answer a short survey. It takes 4 to 5 minutes, and you don’t need an account.</p>
          <a class="part-link" href="/survey">Answer on this device<i>${arrow}</i></a></article>
      </div>
    </section>

    <section class="home-panel pocket">
      <div>${tag('Your dashboard')}
        <h2>Your plan, always with you</h2>
        <p>Everything about your plan is in one place, on your phone or computer.</p>
        <ul>${features.map(feature => `<li>${feature}</li>`).join('')}</ul></div>
      <div class="handset pocket-phone" aria-hidden="true"><p>Your plan</p>
        <div class="pocket-next">${picture('cooking')}<span><small>Your next visit</small><strong>Cooking</strong></span></div>
        <p class="pocket-row">Your schedule</p><p class="pocket-row">Payments</p><p class="pocket-row">Receipts</p></div>
    </section>

    <section class="home-panel closing">
      ${picture('elderly-care', {wide:true})}
      <div><h2>Let’s find the right person for your home.</h2>
        <p>${planPromise}</p>
        <div class="actions"><a class="btn btn-primary" href="/plans">Choose a plan${arrow}</a>${business.phone ? `<a class="btn closing-call" href="tel:${escape(business.phone.replace(/[^\d+]/g, ''))}" data-own>${escape(business.phone)}</a>` : ''}</div></div>
    </section>
    <a class="help-bubble" href="/help"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h14v10H9l-4 3v-3H3zM7 8h6M7 11h4"/></svg><span>Need help?</span></a>
  </div>`;
}
