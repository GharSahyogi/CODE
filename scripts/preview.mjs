// The site with made-up plans and people, to click through: node scripts/preview.mjs
// Everything is in memory and disappears when it stops. Nothing is emailed.
// Sign in with any of these, using the password in scripts/test-app.mjs:
//   admin@example.test         the team
//   meera.shah@example.test    a family whose subscription is ready to start
//   kavita.rao@example.test    a family with a professional to approve
//   asha.pillai@example.test   a cook
import { createServer } from 'node:http';
import { call, connect, handleRequest, join, professional, signInAdmin } from './test-app.mjs';
import { indiaDate } from '../public/agreement-terms.js';

const admin = await signInAdmin();
const plans = [
  ['Cooking', 'Weekday dinners', 'One fresh dinner, five evenings a week.', 'Dinner for up to four people\nYour menu and spice level\nKitchen counter left clean', 22, 90, 8500],
  ['Cooking', 'Breakfast and dinner', 'Two meals a day, six days a week.', 'Breakfast and dinner for up to four\nKitchen counter left clean', 52, 90, 16500],
  ['Babysitter', 'Weekday daytime', 'Regular care while you work.', 'Meals, naps and play\nSchool-day routine\nDaily handover', 22, 480, 24000],
  ['Elderly care', 'Morning companion', 'Company, five mornings a week.', 'Conversation and company\nHelp with the morning routine\nUpdates to one family contact', 22, 180, 14000],
  ['Elderly care', 'Morning help', 'Help with bathing, dressing and meals.', 'Bathing and dressing\nBreakfast and a short walk', 22, 180, 15000, 'month', '', 'Everyday help'],
  ['Elderly care', 'Morning help with continence care', 'The same help, plus changing and washing in private.', 'Changing diapers or pads\nBathing and dressing\nBreakfast and a short walk', 22, 180, 18000, 'month', '', 'Everyday help and continence care'],
  ['Elderly care', 'Two-hour visit', 'Company for an afternoon.', 'Conversation, a walk or a game', null, 120, 500, 'visit'],
  ['Elderly care', 'Four-hour visit', 'Company while you are out.', 'Conversation, a walk or a game', null, 240, 800, 'visit'],
  ['Japa maid', 'Baby care, half days', 'For babies aged 3 to 9 months.', 'Bathing, massage and naps\nBaby clothes and feeding equipment', 26, 240, 12000],
  ['Japa maid', 'Mother and baby, 3 months', 'One price for the first 3 months.', 'Newborn care\nMassage and help for the mother', null, 720, 60000, 'month', 3]
];
for (const [category, name, summary, includes, visits, visit_minutes, price, period = 'month', months = '', kind = ''] of plans) {
  await call('admin/plans/save', {category, name, summary, includes, visits, visit_minutes, price, period, months, kind, notice_days:7}, admin);
}
const saved = (await call('admin/plans', {}, admin)).plans;
for (const plan of saved) await call('admin/plans/status', {id:plan.id, status:'published', revision:plan.revision}, admin);
const dinners = saved.find(plan => plan.name === 'Weekday dinners');

const asha = await professional(admin, 'Asha Pillai', {skills:'Maharashtrian and South Indian home cooking. Hindi and Marathi.', experience:8});
const sunita = await professional(admin, 'Sunita More', {skills:'Everyday vegetarian meals. Hindi and Marathi.', experience:5});
await professional(admin, 'Rekha Joshi', {category:'Babysitter', skills:'Toddlers and school routines. Hindi and English.', experience:6, periods:['morning', 'afternoon']});

const wanted = {plan:dinners.id, plan_revision:dinners.revision, days:['mon', 'tue', 'wed', 'thu', 'fri'], schedule:'Weekdays, 7 pm', details:'Dinner for four. No peanuts.', detailsShown:true};
const meera = await join('Meera Shah', 'family');
const {enquiry} = await connect(admin, meera, asha, wanted);
await call('admin/agreements/offer', {enquiry, plan:dinners.id, title:dinners.name, includes:dinners.includes, price:'8500', period:'month', visits:22, visit_minutes:90, notice_days:7, starts_on:indiaDate()}, admin);

const kavita = await join('Kavita Rao', 'family');
await call('requirements', {category:'Cooking', city:'pune', locality:'Baner', periods:['evening'], ...wanted}, kavita);
const {id} = (await call('dashboard', undefined, kavita)).requirements[0];
await call('admin/introduce', {id, professional:sunita.id}, admin);
await call('enquiries/respond', {id:(await call('dashboard', undefined, sunita.cookie)).enquiries[0].id, status:'accepted'}, sunita.cookie);

const port = Number(process.env.PORT) || 4180;
createServer(handleRequest).listen(port, '127.0.0.1', () => console.log(`Preview with sample data: http://localhost:${port}`));
