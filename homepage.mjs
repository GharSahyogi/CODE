import { planner } from './public/planner.js';
import { scene as picture, spot } from './public/scenes.js';
import { startingPrice, comparison } from './public/compare.js';
import { serviceTile, serviceUrl } from './public/catalogue-view.js';
import { escape } from './public/components.js';
import { services } from './public/services.js';
import { planPromise, pricedFirst } from './public/site-data.js';

const arrow = '<svg class="arrow" width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9h12M10 4l5 5-5 5"/></svg>';
// Wide pictures of each service, to fill a banner.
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


function hero(site) {
  const order = pricedFirst(site);
  return `<section class="shell hero" data-slides>
      <div class="hero-art">${order.map((service, index) => `<div data-slide="${service.id}"${index ? '' : ' data-current'}>${picture(service.id)}</div>`).join('')}</div>
      <div class="hero-inner">
        ${tag('Home care, on your terms')}
        <h1>Regular help at home, <span class="hero-mark">one monthly price.</span></h1>
        <p class="hero-lead">Tell us who you need and when. We find someone we’ve checked, and you approve them before anything starts.</p>
        <form class="hero-search" action="/services" data-home-search>
          <label>${serviceTile(order[0].id, 'hero-icon')}<span class="hero-label">I need</span>
            <select name="q">${order.map(service => `<option value="${escape(service.name)}" data-id="${service.id}">${escape(service.name)}</option>`).join('')}</select></label>
          <button type="button" class="hero-place" data-choose-area><span class="hero-label">In</span><span class="hero-value" data-home-area>Set your area</span></button>
          <button class="btn btn-primary" type="submit">See plans${arrow}</button>
        </form>
        <p class="starting" data-starting>${startingPrice(order[0],site)}</p>
        </div><div class="hero-tabs">
          <button type="button" class="hero-pause" data-slides-pause aria-label="Play illustrations"><svg class="slide-ring" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18" pathLength="1" fill="none" stroke="currentColor" stroke-width="2"/></svg><svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path class="is-pause" d="M4 3h3v10H4zM9 3h3v10H9z"/><path class="is-play" d="M5 3l8 5-8 5z"/></svg></button>
          ${order.map((service, index) => `<button type="button" data-price="${startingPrice(service,site)}" data-show="${service.id}" aria-pressed="${!index}">${serviceTile(service.id)}<span>${escape(service.name)}</span></button>`).join('')}
        </div>
    </section>`;
}

export function homepage(site = {}) {
  const { business = {} } = site;
  return `<div class="care-home">
    ${hero(site)}


    <section class="shell band" id="services">
      ${tag('Our services')}
      <h2>Four kinds of help <span class="swoosh">for your home</span></h2>
      <p class="home-lead">Each one is a separate plan, so you only pay for what you need.</p>
      <div class="service-cards">${services.map(service => `<a href="${serviceUrl(service.id)}" data-tint="${service.id}" data-service-art="${service.id}">
        ${picture(service.id)}
        ${serviceTile(service.id)}
        <span class="service-card-glass"><span class="service-card-text"><strong>${escape(service.name)}</strong>
          <span>${escape(service.summary)}</span>
          <small>${escape(service.chooseFor)}</small></span>
        <span class="service-card-foot"><b>${startingPrice(service,site)}</b><i>${arrow}</i></span></span>
      </a>`).join('')}</div>
    </section>

    <div class="shell" id="compare">${comparison(site)}</div>

    <section class="shell band how" id="how-it-works">
      <div class="how-copy">
        ${tag('How it works')}
        <h2>Help at home, <span class="swoosh">in three steps</span></h2>
        <ol class="big-steps">${steps.map(([title,text],i)=>`<li>${spot(["calendar","person","home"][i])}<button data-step="${i}">${title}</button><p>${text}</p></li>`).join('')}</ol>
      </div>
      <div class="how-phone"><div class="handset"><div data-simulator></div></div></div>
    </section>

    <section class="shell weekly">${planner(site)}</section>

    <section class="home-panel review">
      <div class="review-copy">
        ${tag('Our checks')}
        <h2>Four checks, <span class="swoosh">before you meet</span></h2>
        <p>Our team completes these before an introduction. You can see when each one was done.</p>
        <p class="review-advice">No check can guarantee how someone will behave. Meet in person, ask your own questions and be at home for the first visits.</p>
      </div>
      <div class="review-list">${review.map(([name,does,limit],i)=>`<details><summary>${spot(["person","pin","people","check"][i])}<span>${name}</span></summary><h3>What we do</h3><p>${does}</p><h3>What it can’t tell you</h3><p>${limit}</p></details>`).join('')}</div>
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
        <p>For cooks, babysitters and carers, and for families who want a say in what we offer.</p></div>
      <div class="part-cards">
        <article><div class="part-art part-badge"><div><span>GharSahyogi</span>${picture('japa-maid')}<strong>This could be you</strong></div></div>
          <h3>Looking for work as a cook, babysitter or carer?</h3>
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

    <section class="home-panel closing">
      ${picture('elderly-care')}
      <div><h2>Let’s find the right person for your home.</h2>
        <p>${planPromise}</p>
        <div class="actions"><a class="btn btn-primary" href="/plans">Choose a plan${arrow}</a>${business.phone ? `<a class="btn closing-call" href="tel:${escape(business.phone.replace(/[^\d+]/g, ''))}" data-own>${escape(business.phone)}</a>` : ''}</div></div>
    </section>
    <a class="help-bubble" href="/help"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h14v10H9l-4 3v-3H3zM7 8h6M7 11h4"/></svg><span>Need help?</span></a>
  </div>`;
}
