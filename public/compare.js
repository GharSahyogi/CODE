import { services } from './services.js';
import { escape, paise } from './components.js';
import { planPrice, planTerms, plansFor } from './site-data.js';

// Public reference prices for installations without published plans. These have no booking IDs.
const rates = [
  ['Babysitter',4,15499], ['Babysitter',8,24999], ['Babysitter',4,999,'visit'], ['Babysitter',6,1499,'visit',1249], ['Babysitter',8,1999,'visit',1699],
  ['Japa maid',4,15499,'month',0,'Baby care'], ['Japa maid',8,25000,'month',0,'Baby care'],
  ['Japa maid',8,39999,'month',0,'Mother and baby care'], ['Japa maid',8,90000,'package',0,'Mother and baby care'],
  ['Elderly care',4,17699,'month',0,'Daily living help'], ['Elderly care',8,28319,'month',0,'Daily living help'],
  ['Elderly care',4,20699,'month',0,'Daily living help with continence care'], ['Elderly care',8,31319,'month',0,'Daily living help with continence care']
].map(([category,hours,price,term,offer,kind]) => ({
  category, visit_minutes:hours*60, price_paise:price*100, kind,
  period:term==='visit'?'visit':'month', months:term==='package'?3:null,
  visits:term==='visit'?null:26, notice_days:term==='visit'?null:7, offer
}));
export function choices(service,site) {
  const live = plansFor(service,site);
  if (!live.length) return rates.filter(p=>p.category===service.name);
  // Earlier Japa plans have a descriptive name but no structured kind.
  return live.map(plan=>{
    const kind = plan.kind || (service.id==='japa-maid' ? plan.name.split(',')[0] : '');
    const offer = plan.period==='visit' && plan.summary?.match(/first visit is ₹([0-9,]+)/i);
    return {...plan,kind,offer:offer ? Number(offer[1].replaceAll(',','')) : null};
  }).sort((a,b)=>Number(a.period==='visit')-Number(b.period==='visit'));
}
export function startingPrice(service,site) {
  const [first] = choices(service,site).sort((a,b)=>a.price_paise-b.price_paise);
  return first ? 'From '+planPrice(first) : 'Prices coming soon';
}
const term = p => p.months ? p.months+' months' : p.period==='visit'?'One visit':p.period==='month'?'Monthly':p.period;
const length = p => p.visit_minutes ? p.visit_minutes/60+' hours' : p.name;
const fields = {kind:p=>p.kind, term, length};
const fieldNames = {service:'Service',kind:'Care type',term:'Commitment',length:'Visit length'};
function row(key,values,selected) {
  return `<fieldset><legend>${fieldNames[key]}</legend>${values.map((v,i)=>`<button type="button" data-pick="${key}" data-index="${i}" aria-pressed="${selected===v}">${escape(v)}</button>`).join('')}</fieldset>`;
}
export function comparison(site,id='babysitting',index=0,locked=false) {
  const service = services.find(s=>s.id===id);
  const plans = choices(service,site);
  const plan = plans[index];
  let pool = plans;
  let controls = '';
  if (plan) for (const [key,value] of Object.entries(fields)) {
    const options = [...new Set(pool.map(value))];
    if (options.every(Boolean)) controls += row(key,options,value(plan));
    pool = pool.filter(p=>value(p)===value(plan));
  }
  const note = id==='japa-maid' ? (/mother/i.test(plan?.kind)?'First 3 months after birth · with breaks':'Baby care only · 3 to 9 months') :
    id==='babysitting'?'One child · 9 months to under 4 years':id==='elderly-care'?'Non-medical care':'';
  return `<section class="compare" data-service="${id}" data-choice="${index}" ${locked?'data-locked':''}>
    <div><h2>${escape(service.name)}</h2><p>${note}</p>
    ${locked?'':row('service',services.map(s=>s.name),service.name)}
    ${controls}</div><div class="quote">
    <div aria-live="polite"><strong>${plan?'<span class="visually-hidden">Price</span> '+planPrice(plan):'Prices coming soon'}</strong>
    ${plan?`<p>${escape(planTerms(plan))}</p>`:''}
    ${plan?.offer?`<p><span>First visit offer</span> <b>${paise(plan.offer*100)}</b></p>`:''}
    ${plan?.period==='month' && plan.visit_minutes===240 && id!=='cooking'?'<p>We confirm 4-hour plans before you book, as it depends on who is free.</p>':''}</div>
    <button class="btn btn-primary" data-preview>${plan?'Preview booking terms':'Notify me'}</button>
    <a href="/services/${id}#care-scope">What’s covered</a></div></section>`;
}
export function pick(box,button,site) {
  const {service,choice} = box.dataset;
  const {pick:key,index} = button.dataset;
  if (key==='service') return comparison(site,services[index].id);
  let pool = choices(services.find(s=>s.id===service),site);
  const plans = pool;
  for (const [name,value] of Object.entries(fields)) {
    const selected = name===key ? [...new Set(pool.map(value))][index] : value(plans[choice]);
    const matches = pool.filter(p=>value(p)===selected);
    if (matches.length) pool = matches;
  }
  return comparison(site,service,plans.indexOf(pool[0]),box.hasAttribute('data-locked'));
}
export function preview(box,site) {
  const service = services.find(s=>s.id===box.dataset.service);
  const plan = choices(service,site)[box.dataset.choice];
  return `<form method="dialog"><button class="btn btn-ghost">Close</button></form>
    <h2 id="preview-heading">${escape(service.name)}</h2>
    ${plan?`<h3>${planPrice(plan)}</h3><p>${escape(plan.kind || "")}</p>
    ${plan.offer?`<p><span>First visit offer</span> <b>${paise(plan.offer*100)}</b></p>`:""}<p>${escape(planTerms(plan))}</p>
    ${plan.months===3 && service.id==="japa-maid"?"<p>If you choose to stop early, the visits you had are charged at our monthly price.</p>":""}
    <p>You pay nothing until you’ve met and approved your professional and accepted the terms.</p>
    <p>Your address stays private until a visit is booked. We never ask for card numbers or a UPI PIN.</p>
    ${plan.period==='visit'?'':'<p>Cancel from your dashboard at any time. Your plan’s notice period applies.</p>'}
    <a href="/terms">Service terms</a>`:''}
    ${!plan?.id?'<p>Sign in to request an update when bookings open in your area.</p>':''}
    <button class="btn btn-primary" data-action="subscribe" data-category="${escape(service.name)}" ${plan?.id?`data-plan="${escape(String(plan.id))}"`:''}>${plan?.id?'Choose this plan':'Tell me when it opens'}</button>`;
}
