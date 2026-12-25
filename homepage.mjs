import { servicePhoto, serviceUrl } from './public/catalogue-view.js';
import { escape } from './public/components.js';
import { planner } from './public/planner.js';
import { services } from './public/services.js';
import { planPromise, priceFrom } from './public/site-data.js';

const steps = [
  ['Choose a plan', 'Pick the service, your days and the day you’d like to start. The price is on the plan.'],
  ['We find your professional', 'We look for someone who has passed our checks, serves your area and is free on your days.'],
  ['You approve them', 'See their completed checks, then say yes or ask for someone else.'],
  ['Your month begins', 'Accept the terms and visits start. Your schedule, payments and receipts are in your dashboard.']
];

// Public wording for the checks in public/checks.js.
const review = [
  ['Photo ID', 'We see the original and match the photo and name to the person.'],
  ['Home address', 'We confirm where they live now, not only the address on their ID.'],
  ['Two references', 'We contact both before the first introduction.'],
  ['Police verification', 'We see a document issued in the last 12 months.']
];

const questions = [
  ['When do I pay?', `${planPromise} The site never asks for card numbers or a UPI PIN.`],
  ['How do I cancel?', 'Open your dashboard and choose Cancel subscription. You’ll see your last day before you confirm. It follows the notice shown on your plan.'],
  ['What if the professional doesn’t suit us?', 'Say no before you start and we’ll look for someone else. After that, you can ask for a replacement for any visit. It depends on who is available.'],
  ['Can I change a visit?', 'Yes. Ask for a new time from your schedule. Your booked visit stays in place until you accept the new one.'],
  ['Who sees my address?', 'Only our team and your professional, and only while a visit is booked.']
];

export function homepage(site = {}) {
  return `<div class="care-home">
    <section class="hero"><div class="shell hero-grid">
      <div class="hero-copy">
        <h1>Monthly help at home, on the days you tick.</h1>
        <p>Cooks, nannies, babysitters and companions for older parents, on one simple subscription.</p>
      </div>
      ${planner(site)}
    </div></section>

    <section class="shell band" id="services">
      <h2>Four kinds of help, each with its own plan</h2>
      <div class="help-list">${services.map(service => `<article>
        ${servicePhoto(service.id)}
        <h3><a href="${serviceUrl(service.id)}">${escape(service.name)}</a></h3>
        <p>${escape(service.summary)}</p>
        <p class="help-price">${priceFrom(service, site) || 'Prices coming soon'}</p>
      </article>`).join('')}</div>
    </section>

    <section class="handoff" id="how-it-works"><div class="shell band">
      <h2>From plan to first visit</h2>
      <ol class="leaves">${steps.map(([title, text]) => `<li><h3>${title}</h3><p>${text}</p></li>`).join('')}</ol>
    </div></section>

    <section class="shell band review">
      <div class="review-copy">
        <h2>What our review checks, and what it doesn’t</h2>
        <p>Our team reads every profile and completes four checks before an introduction. You can see when each one was done.</p>
        <p>No check can guarantee how someone will behave. Meet in person, ask your own questions and be at home for the first visits.</p>
      </div>
      <ul class="review-checks">${review.map(([name, text]) => `<li><h3>${name}</h3><p>${text}</p></li>`).join('')}</ul>
    </section>

    <section class="shell band questions side-by-side">
      <h2>Before you subscribe</h2>
      <div class="care-guideline-list">${questions.map(([question, answer]) => `<details><summary>${question}</summary><p>${answer}</p></details>`).join('')}</div>
    </section>

    <section class="work"><div class="shell work-grid">
      <div>
        <h2>Looking for work as a cook, nanny or carer?</h2>
        <p>List your skills, the areas you serve and the days you’re free. You choose which families to work with.</p>
        <button type="button" class="btn btn-secondary" data-action="professional">Create professional account</button>
      </div>
      <img src="/care/team.webp" width="990" height="990" loading="lazy" alt="Illustrative portrait of a nanny holding a blanket and a cook holding a wooden spoon">
    </div></section>

    <p class="shell invited">Received a Founding 100 card? <a href="/founding-100">See how to register</a></p>
  </div>`;
}
