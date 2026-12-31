import test from 'node:test';
import assert from 'node:assert/strict';
import { choices, comparison, pick, preview } from './public/compare.js';
import { services } from './public/services.js';
import { scene } from './public/scenes.js';
import { translatePage } from './public/translate.js';

const box = (service,choice=0) => ({dataset:{service,choice},hasAttribute:()=>false});
const button = (pick,index) => ({dataset:{pick,index}});

test('reference prices cover each duration without creating a bookable plan',()=>{
  const amounts = Object.fromEntries(services.map(s=>[s.id,choices(s,{}).map(p=>p.price_paise/100)]));
  assert.deepEqual(amounts,{
    babysitting:[15499,24999,999,1499,1999],
    'japa-maid':[15499,25000,39999,90000],
    cooking:[],
    'elderly-care':[17699,28319,20699,31319]
  });
  assert.match(comparison({},'babysitting',3),/₹1,249/);
  assert.match(comparison({},'babysitting',4),/₹1,699/);
  assert.doesNotMatch(preview(box('babysitting',4),{}),/data-plan=|notice/);
  assert.match(pick(box('elderly-care',1),button('kind',1),{}),/₹31,319/);
  assert.match(preview(box('cooking'),{}),/data-category="Cooking"/);
});

test('live prices and IDs take precedence, including older plans without a kind',()=>{
  const plans = ['Baby care, 8 hours','Mother and baby care, monthly','Mother and baby care, 3 months'].map((name,i)=>({
    name,category:'Japa maid',kind:'',period:'month',months:i===2?3:null,visit_minutes:480,
    id:i+1,price_paise:[2500000,3999900,9000000][i]
  }));
  assert.match(pick(box('japa-maid'),button('kind',1),{plans}),/₹39,999/);
  assert.match(pick(box('japa-maid',1),button('term',1),{plans}),/₹90,000/);
  assert.match(preview(box('japa-maid',2),{plans}),/data-plan="3"/);
  const visit = {category:'Babysitter',id:16,period:'visit',visit_minutes:360,price_paise:149900,summary:'Your first visit is ₹1,249.'};
  assert.match(comparison({plans:[visit]}),/₹1,249/);
  assert.doesNotMatch(comparison({plans:[visit]}),/₹15,499/);
});

test('all services have distinct vector scenes and translated plan controls',()=>{
  assert.equal(new Set(services.map(s=>scene(s.id))).size,4);
  for (const service of services) {
    assert.doesNotMatch(scene(service.id),/undefined|<image/);
    const hindi = translatePage(comparison({},service.id));
    assert.doesNotMatch(hindi,/Preview booking terms|Notify me|Visit length|Commitment/);
  }
});
