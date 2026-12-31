// The three pages that explain how the service works. The policies are in public-pages.mjs.
import { checksBand } from './homepage.mjs';
import { contactForm } from './public/contact-view.js';
import { planPromise } from './public/site-data.js';

export const pageHead = (title, lead, more = '') => `<section class="page-head shell"><h1>${title}</h1>${lead ? `<p class="lead">${lead}</p>` : ''}${more}</section>`;

const howSteps = [
  ['Choose a plan', 'Pick a service and a plan. The price, visits and notice are on it. Tell us your days, area and the duties you need help with.'],
  ['We find your professional', 'Our team looks for someone who serves your area and is free on your days. You can also browse professionals and choose one yourself.'],
  ['You approve them', 'See their completed checks, then say yes or ask for someone else.'],
  ['Start your month', 'Accept the terms, then the professional sets regular days and you accept once. Add your address, which only our team and that professional can see. You pay GharSahyogi, and we pay the professional.'],
  ['Changing or stopping', 'From your schedule, you can ask for a new time or a replacement. To stop, choose Cancel subscription on your dashboard. You’ll see your last day before you confirm.']
];
const howItWorks = ([title, lead], site) => `${pageHead(title, lead)}
  <ol class="shell split-list">${howSteps.map(([step, text]) => `<li class="split"><h2>${step}</h2><p>${site.direct ? text.replace('choose one yourself.', 'choose one yourself: we ask them straight away, and you’re matched when they accept.') : text}</p></li>`).join('')}</ol>
  ${checksBand()}
  <section class="shell band closing"><h2>Let’s find the right person for your home.</h2><div class="actions"><a class="btn btn-primary" href="/plans">Choose a plan</a></div></section>`;

const ready = ['Your original photo ID', 'Proof of where you live', 'A police verification document from the last 12 months', 'Two people we can contact about your work'];
const join = ([title, lead]) => `<section class="shell page-side"><div><h1>${title}</h1><p class="lead">${lead}</p>
      <p class="join-pay">Your pay comes from us, not from the family. You get a written work agreement before your first visit.</p>
      <button type="button" class="btn btn-primary" data-action="professional">Create professional account</button></div>
    <img src="/drawings/key.svg" width="510" height="370" fetchpriority="high" alt="A house key with a paper tag"></section>
  <section class="cream-band"><div class="shell page-side is-top"><div><h2>What to have ready</h2>
      <p class="lead">Before you meet your first family, our team will ask for these. Tick what you already have. This list is only for you and isn’t sent to us.</p></div>
    <div class="ready-ticks">${ready.map(item => `<label class="check"><input type="checkbox"><span>${item}</span></label>`).join('')}</div></div></section>
  <section class="shell band page-words"><h2>We don’t keep copies of your documents or ID numbers.</h2>
    <p class="lead">You choose whether we offer you work and whether families can see your approved profile in the directory.</p></section>`;

const questions = [
  ['When do I pay?', `${planPromise} Please pay only GharSahyogi, never the professional. The site never asks for card numbers or a UPI PIN.`],
  ['How do I cancel?', 'Open your dashboard and choose Cancel subscription. You’ll see your last day before you confirm. It follows the notice shown on your plan.'],
  ['What if the professional doesn’t suit us?', 'Say no before you start and we’ll look for someone else. After that, you can ask for a replacement for any visit. It depends on who is available.'],
  ['Can I change a visit?', 'Yes. Ask for a new time from your schedule. Your booked visit stays in place until you accept the new one.'],
  ['Who sees my address?', 'Only our team and your professional, and only while a visit is booked.'],
  ['I have an account. Where do I write to you?', 'Families and professionals can message us from the Support section of their dashboard, about a visit, attendance or anything else. Replies appear there and in Updates.']
];
const help = ([title, lead], site, reach) => `<section class="shell page-side is-top"><div><h1>${title}</h1><p class="lead">${lead}</p>
      ${reach ? `<div class="help-reach"><h2>Contact us</h2><p>${reach}</p></div>` : ''}
      <img class="help-art" src="/drawings/tea.svg" width="600" height="600" alt="A brass kettle, a glass of tea and a pair of spectacles"></div>
    <div class="help-form"><h2>Send us a message</h2>${contactForm()}</div></section>
  <section class="danger-band"><div class="shell"><div><h2>If someone is in danger, call 112</h2>
      <p>We don’t monitor messages for emergencies. For a safety concern, use Safety on your dashboard, or the link on any visit. Only our team can read it.</p></div>
    <a class="btn btn-call" href="tel:112">Call 112</a></div></section>
  <section class="shell band questions"><h2>What families ask first</h2>
    ${questions.map(([question, answer]) => `<details name="questions"><summary>${question}</summary><p>${answer}</p></details>`).join('')}
    <div class="questions-end"><p>Sign in to see your visits, payments and anything that needs your decision.</p><button type="button" class="btn btn-secondary" data-action="login">Sign in</button></div></section>`;

export const information = { '/how-it-works':howItWorks, '/join':join, '/help':help };
