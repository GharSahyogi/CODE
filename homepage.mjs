import { serviceRows } from './public/catalogue-view.js';
import { planner } from './public/planner.js';

// Who acts at each step. The page draws one lane for each party, so the hand-offs are visible.
const lanes = ['You', 'Our team', 'The professional'];
const steps = [
  ['You', 'Send a request', 'Choose the service, days, area and budget. Sending it is free.'],
  ['Our team', 'Looks for a match', 'We compare your request with reviewed profiles in your area.'],
  ['The professional', 'Accepts or declines', 'They read what you need before deciding.'],
  ['You', 'Decide whether to connect', 'Nothing goes ahead until you both say yes.']
];

// Public wording for the checks in public/checks.js.
const review = [
  ['Photo ID', 'We see the original and match the photo and name to the person.'],
  ['Home address', 'We confirm where they live now, not only the address on their ID.'],
  ['Two references', 'We contact both before the first introduction.'],
  ['Police verification', 'We see a document issued in the last 12 months.']
];

export function homepage() {
  return `<div class="care-home">
    <section class="hero"><div class="shell hero-grid">
      <div class="hero-copy">
        <h1>Help at home, on the days you need it.</h1>
        <p>Cooks, nannies, babysitters and companions for older parents. Fill your week and we’ll look for someone who fits it.</p>
      </div>
      ${planner()}
    </div></section>

    <section class="shell band" id="services">
      <h2>What each kind of help covers</h2>
      ${serviceRows('h3')}
    </section>

    <section class="handoff" id="how-it-works"><div class="shell band">
      <h2>Four steps, and either side can say no</h2>
      <div class="lanes">
        ${lanes.map((name, index) => `<span class="lane" data-lane="${index + 1}" aria-hidden="true">${name}</span>`).join('')}
        <ol>${steps.map(([who, title, text]) => `<li data-lane="${lanes.indexOf(who) + 1}"><span class="lane-who">${who}</span><h3>${title}</h3><p>${text}</p></li>`).join('')}</ol>
      </div>
      <a class="btn btn-secondary" href="/how-it-works">Read how introductions work</a>
    </div></section>

    <section class="shell band review">
      <div class="review-copy">
        <h2>What our review checks, and what it doesn’t</h2>
        <p>Our team reads every profile and completes four checks before an introduction. You can see when each one was done.</p>
        <p>No check can guarantee how someone will behave. Meet in person, ask your own questions and be at home for the first visits.</p>
      </div>
      <ul class="review-checks">${review.map(([name, text]) => `<li><h3>${name}</h3><p>${text}</p></li>`).join('')}</ul>
    </section>

    <section class="work"><div class="shell work-grid">
      <div>
        <h2>Looking for work as a cook, nanny or carer?</h2>
        <p>List your skills, the areas you serve and the days you’re free. You choose which introductions to accept.</p>
        <button type="button" class="btn btn-primary" data-action="professional">Create professional account</button>
      </div>
      <img src="/care/team.webp" width="990" height="990" loading="lazy" alt="Illustrative portrait of a nanny holding a blanket and a cook holding a wooden spoon">
    </div></section>

    <p class="shell invited">Received a Founding 100 card? <a href="/founding-100">See how to register</a></p>
  </div>`;
}
