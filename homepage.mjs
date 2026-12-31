import { drawing, serviceUrl } from './public/catalogue-view.js';
import { dayParts, weekdays } from './public/areas.js';
import { escape, segments } from './public/components.js';
import { choosePlan, chosenPlan, describePlan, planner } from './public/planner.js';
import { services } from './public/services.js';
import { planPromise, priceFrom, pricedFirst, startingService } from './public/site-data.js';

const steps = [
  ['choose', 'Choose', 'Pick a service, your days and your times. The price is on the plan.'],
  ['approve', 'Approve', 'We find someone who has passed our checks. You say yes, or ask for someone else.'],
  ['relax', 'Relax', 'Accept the terms and visits start. Your schedule, payments and receipts are in your dashboard.']
];

// Public wording for the checks in public/checks.js: what each one is, and what it leaves open.
const review = [
  ['Photo ID', 'We see the original and match the photo and name to the person.', 'How they work, or how they’ll get on with your family.'],
  ['Home address', 'We confirm where they live now, not only the address on their ID.', 'Whether they move after we’ve checked.'],
  ['Two references', 'We contact both before the professional meets any family.', 'More than two people’s experience of them.'],
  ['Police verification', 'We see a document issued in the last 12 months.', 'Anything that happened after the date on it.']
];
// Used here and on How it works. One check is open at a time.
export const checksBand = () => `<section class="checks-band" aria-labelledby="checks-title"><div class="shell">
    <div><h2 id="checks-title">Four checks before you meet</h2>
      <p>Checks can’t guarantee how someone will behave, so meet in person before work begins.</p>
      <img class="checks-seal" src="/drawings/seal.svg" width="200" height="200" loading="lazy" alt=""></div>
    <div>${review.map(([name, does, limit], index) => `<details name="checks"${index ? '' : ' open'}><summary>${name}</summary>
      <dl><div><dt>What we do</dt><dd>${does}</dd></div><div><dt>What it can’t tell you</dt><dd>${limit}</dd></div></dl></details>`).join('')}</div>
  </div></section>`;

function opening(site) {
  const first = startingService(site);
  return `<section class="opening shell">
      <h1>Regular help at home, <span>one monthly price.</span></h1>
      <p class="lead">${planPromise}</p>
      <a class="btn btn-primary" href="/plans">Explore plans</a>
      <div class="opening-art" aria-hidden="true">${services.map(service => `<div data-art="${service.id}"${service === first ? ' data-current' : ''}>${drawing(service.id, {described:false, eager:service === first})}</div>`).join('')}</div>
      <form class="home-search" action="/services" data-home-search>
        <label><span>I need</span><select name="q">${pricedFirst(site).map(service => `<option value="${escape(service.name)}" data-id="${service.id}" ${service === first ? 'selected' : ''}>${escape(service.name)}</option>`).join('')}</select></label>
        <button type="button" class="home-place" data-choose-area><span>In</span><b data-home-area>Set your area</b></button>
        <p class="home-from">${services.map(service => `<span data-from="${service.id}"${service === first ? '' : ' hidden'}>${priceFrom(service, site) || 'Prices coming soon'}</span>`).join('')}</p>
        <button class="btn btn-dark" type="submit">See plans</button>
      </form>
    </section>`;
}

// One service at a time. The choice is made of radio buttons, so it works before any script (pages.css).
const showcase = site => `<section class="showcase shell" id="services" aria-labelledby="services-title">
      <h2 id="services-title">Four kinds of help for your home</h2>
      ${segments('show', 'Our services', pricedFirst(site).map(service => [service.id, escape(service.name)]), pricedFirst(site)[0].id)}
      <div class="showcase-panels">${services.map(service => `<article data-panel="${service.id}">
        ${drawing(service.id)}
        <div><h3>${escape(service.name)}</h3><p>${escape(service.summary)}</p>
          <p class="price-from">${priceFrom(service, site) || 'Prices coming soon'}</p>
          <a href="${serviceUrl(service.id)}">See what’s covered<span class="visually-hidden"> by ${escape(service.name)}</span></a></div>
        <div class="showcase-list"><h4>Can include</h4><ul>${service.includes.slice(0, 3).map(item => `<li>${escape(item)}</li>`).join('')}</ul></div>
        <div class="showcase-list"><h4>Outside this service</h4><ul>${service.excludes.slice(0, 3).map(item => `<li>${escape(item)}</li>`).join('')}</ul></div>
      </article>`).join('')}</div>
    </section>`;

const pills = (name, items) => `<div>${items.map(([value, label, small]) => `<label class="option"><input type="checkbox" form="plan-form" name="${name}" value="${value}"><span>${label}${small ? `<small>${small}</small>` : ''}</span></label>`).join('')}</div>`;
const answer = (ask, yes, no) => `<div class="sample" data-sample>
      <div data-sample-ask>${ask}<div class="actions"><button type="button" class="btn btn-primary" data-sample-answer="yes">${yes[0]}</button><button type="button" class="btn btn-secondary" data-sample-answer="no">${no[0]}</button></div></div>
      ${[['yes', yes[1]], ['no', no[1]]].map(([key, text]) => `<div data-sample-said="${key}" hidden><p role="status">${text}</p><button type="button" class="btn btn-ghost" data-sample-again>Change your answer</button></div>`).join('')}
    </div>`;

// The days and times are real and go with the plan chosen above. The rest is a sample, and says so.
function threeSteps(site) {
  const service = startingService(site);
  const chosen = choosePlan(site.plans ?? [], { category:service.name });
  return `<section class="steps-band" id="how-it-works" aria-labelledby="steps-title"><div class="shell">
      <h2 id="steps-title">Three steps, then it runs from your dashboard</h2>
      ${segments('step', 'How it works', steps.map(([id, name]) => [id, name]), 'choose')}
      ${steps.map(([id, , text]) => `<p class="lead" data-step="${id}">${text}</p>`).join('')}
      <div class="tablet"><div class="tablet-screen">
        <div data-step="choose">
          <p class="chosen-plan" data-plan-chosen>${chosenPlan(chosen, service)}</p>
          <fieldset class="options"><legend>Which days?</legend>${pills('days', weekdays)}</fieldset>
          <fieldset class="options"><legend>What time of day?</legend>${pills('periods', dayParts.map(([id, label]) => [id, ...label.match(/^(.*?) \((.*)\)$/).slice(1)]))}</fieldset>
          <p class="muted" role="status" data-plan-summary>${describePlan({ days:[], periods:[] })}</p>
          <button class="btn btn-primary" type="submit" form="plan-form">Choose this plan</button>
        </div>
        <div data-step="approve">
          <p class="sample-person"><span aria-hidden="true">SD</span><b>Sunita Devi</b></p>
          <dl class="price-facts">${[['Photo ID', 'Seen'], ['Home address', 'Confirmed'], ['Two references', 'Contacted'], ['Police verification', 'Seen']].map(([name, done]) => `<div><dt>${name}</dt><dd>${done}</dd></div>`).join('')}</dl>
          ${answer('<p class="sample-ask">Would you like to go ahead with Sunita?</p>', ['Accept', 'You said yes. Next, you read the terms and accept them.'], ['Ask for someone else', 'We’ll look for someone else. You owe nothing.'])}
        </div>
        <div data-step="relax">
          <p class="muted">Your next visit</p><p class="sample-next">Monday, 9 am</p>
          ${answer('<p class="sample-ask">Sunita asks to come at 10 am on Saturday.</p>', ['Accept 10 am', 'Saturday is now at 10 am.'], ['Keep 9 am', 'Saturday stays at 9 am.'])}
          <div class="sample-cancel"><label>If you cancel on<input type="date" data-cancel-on></label><p role="status" data-last-day>You’ll see your last day before you confirm.</p></div>
        </div>
      </div></div>
      <p class="muted">Sunita Devi and these visits are made up, to show how it works.</p>
    </div></section>`;
}

const promises = [
  ['Meet and approve first', planPromise],
  ['Never a card number or UPI PIN', 'The site never asks for either one.'],
  ['Your address stays private', 'Only our team and your professional see it, and only while a visit is booked.']
];

export function homepage(site = {}) {
  const { business = {} } = site;
  return `<div class="care-home">
    ${opening(site)}
    ${showcase(site)}
    <section class="shell price-section" aria-labelledby="price-title"><h2 id="price-title">See the full price before you choose</h2>${planner(site)}</section>
    ${threeSteps(site)}
    ${checksBand()}
    <section class="shell band"><h2 class="visually-hidden">What to expect from us</h2>
      <div class="promises">${promises.map(([title, text]) => `<div><h3>${title}</h3><p>${text}</p></div>`).join('')}</div></section>
    <section class="shell closing"><img src="/drawings/key.svg" width="510" height="370" loading="lazy" alt="">
      <h2>Let’s find the right person for your home.</h2>
      <div class="actions"><a class="btn btn-primary" href="/plans">Choose a plan</a>${business.phone ? `<a class="btn btn-secondary" href="tel:${escape(business.phone.replace(/[^\d+]/g, ''))}" data-own>${escape(business.phone)}</a>` : ''}</div></section>
  </div>`;
}
