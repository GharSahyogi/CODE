import { serviceUrl } from './public/catalogue-view.js';
import { services } from './public/services.js';
import { escape } from './public/components.js';
import { planner } from './public/planner.js';

const service = id => services.find(item => item.id === id);
const photo = (name, alt, width, height) => `<img src="/care/${name}.webp" alt="${alt}" width="${width}" height="${height}" loading="lazy">`;

// Each photo block covers one kind of help. Childcare holds two services because families often confuse them.
const scope = id => {
  const {name, summary, chooseFor, includes, excludes} = service(id);
  return `<div class="help-entry"><h3><a href="${serviceUrl(id)}">${escape(name)}</a></h3><p>${escape(summary)}</p>
    <dl><dt>Choose this for</dt><dd>${escape(chooseFor)}</dd><dt>Can include</dt><dd>${escape(includes[0])}</dd><dt>Not included</dt><dd>${escape(excludes[0])}</dd></dl></div>`;
};

const steps = [
  ['You', 'Send a request', 'Choose the service, days, area and budget. Sending it is free.'],
  ['Our team', 'Looks for a match', 'We compare your request with reviewed profiles in your area.'],
  ['The professional', 'Accepts or declines', 'They read what you need before deciding.'],
  ['You', 'Decide whether to connect', 'Nothing goes ahead until you both say yes.']
];

export function homepage() {
  return `<div class="care-home">
    <section class="care-hero"><div class="care-wrap">
      <div class="care-hero-copy">
        <h1>Help at home, on the days you need it.</h1>
        <p>Cooks, nannies, babysitters and companions for older parents. Mark your week and we’ll look for someone who fits it.</p>
      </div>
      <img class="care-team" src="/care/team.webp" width="990" height="990" fetchpriority="high" alt="Illustrative portrait of a nanny holding a blanket and a cook holding a wooden spoon">
      ${planner()}
    </div></section>

    <section class="care-wrap care-section" id="services">
      <h2>What each kind of help covers</h2>
      <div class="help-grid">
        <article class="help-childcare">${photo('childcare', 'Reading a picture book with a child at home', 509, 1024)}
          <div class="help-pair">${scope('babysitting')}${scope('nanny')}</div></article>
        <article>${photo('cooking', 'Preparing fresh vegetables in a home kitchen', 509, 1024)}${scope('cooking')}</article>
        <article>${photo('companionship', 'Sharing tea and conversation with an older adult', 509, 1024)}${scope('elderly-care')}</article>
      </div>
    </section>

    <section class="care-steps" id="how-it-works"><div class="care-wrap care-section">
      <h2>Four steps, and either side can say no</h2>
      <ol>${steps.map(([who, title, text]) => `<li><span>${who}</span><h3>${title}</h3><p>${text}</p></li>`).join('')}</ol>
      <a class="btn btn-secondary" href="/how-it-works">Read how introductions work</a>
    </div></section>

    <section class="care-wrap care-section care-review">
      <h2>What our review checks, and what it doesn’t</h2>
      <div><h3>We read every profile</h3><p>Our team goes through a professional’s experience, skills, duties and availability before suggesting them to a family.</p></div>
      <div><h3>We complete four checks</h3><p>Before an introduction, our team sees original photo ID, confirms the home address, contacts two references and sees a police verification document. You can see when each one was done.</p></div>
      <div><h3>What a check can’t tell you</h3><p>No check can guarantee how someone will behave. Meet in person, ask your own questions and be at home for the first visits.</p></div>
    </section>

    <section class="care-work"><div class="care-wrap">
      <div><h2>Looking for work as a cook, nanny or carer?</h2>
        <p>List your skills, the areas you serve and the days you’re free. You choose which introductions to accept.</p></div>
      <button type="button" class="btn" data-action="professional">Create professional account</button>
    </div></section>

    <p class="care-wrap care-founding">Received a Founding 100 card? <a href="/founding-100">Enter your invitation code</a></p>
  </div>`;
}
