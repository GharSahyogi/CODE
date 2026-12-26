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

export function homepage(site = {}) {
  return `<div class="care-home">
    <section class="hero"><div class="shell hero-grid">
      <div class="hero-copy">
        <h1>Regular help at home, for one monthly price.</h1>
        <p>Tell us who you need and when. We find someone we’ve checked, and you approve them before anything starts.</p>
      </div>
      ${planner(site)}
    </div></section>

    <section class="shell band" id="services">
      <div class="section-lead"><h2>Four kinds of help for your home</h2>
        <p>Each one is a separate plan, so you only pay for what you need. Here’s who it suits and what the work can include.</p></div>
      <div class="help-list">${services.map(service => `<article>
        ${servicePhoto(service.id)}
        <div>
          <h3><a href="${serviceUrl(service.id)}">${escape(service.name)}</a></h3>
          <p>${escape(service.description)}</p>
          <dl>
            <div><dt>Choose this for</dt><dd>${escape(service.chooseFor)}</dd></div>
            <div><dt>Can include</dt><dd><ul>${service.includes.map(item => `<li>${escape(item)}</li>`).join('')}</ul></dd></div>
            <div><dt>Not included</dt><dd>${escape(service.excludes[0])}</dd></div>
          </dl>
          ${priceFrom(service, site) ? `<p class="help-price">${priceFrom(service, site)}</p>` : ''}
        </div>
      </article>`).join('')}</div>
    </section>

    <section class="handoff" id="how-it-works"><div class="shell band">
      <h2>From plan to first visit</h2>
      <ol class="steps">${steps.map(([title, text]) => `<li><h3>${title}</h3><p>${text}</p></li>`).join('')}</ol>
    </div></section>

    <section class="shell band review">
      <div class="section-lead"><h2>What our review checks, and what it doesn’t</h2>
        <p>Our team reads every profile and completes four checks before an introduction. You can see when each one was done.</p></div>
      <table>
        <thead><tr><th scope="col">Check</th><th scope="col">What we do</th><th scope="col">What it can’t tell you</th></tr></thead>
        <tbody>${review.map(([name, does, limit]) => `<tr><th scope="row">${name}</th><td>${does}</td><td><span class="cell-label">What it can’t tell you</span>${limit}</td></tr>`).join('')}</tbody>
      </table>
      <p class="review-advice">No check can guarantee how someone will behave. Meet in person, ask your own questions and be at home for the first visits.</p>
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

    <section class="shell band survey-invite">
      <img src="/survey-qr.svg" width="200" height="200" alt="QR code that opens the household survey">
      <div><h2>How do you manage help at home?</h2>
        <p>Scan the code with your phone to answer a short survey. It takes 4 to 5 minutes, and you don’t need an account.</p>
        <a class="btn btn-secondary" href="/survey">Answer on this device</a></div>
    </section>

    <p class="shell invited">Received a Founding 100 card? <a href="/founding-100">See how to register</a></p>
  </div>`;
}
