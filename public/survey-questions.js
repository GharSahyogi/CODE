// The household survey: what is asked, in order, and when a question is left out. The page draws it, the server checks
// answers against it and the team's list takes its labels from it, so a change here is a change everywhere.
// Based on pages 1 to 3 of the printed Founding 100 survey, reworded where that spoke to the interviewer.
const text = (id, label, more) => ({ id, label, type:'text', max:150, ...more });
const long = (id, label, more) => ({ id, label, type:'long', max:400, ...more });
const number = (id, label, max, more) => ({ id, label, type:'number', max, ...more });
const one = (id, label, options, more) => ({ id, label, type:'one', options, ...more });
const many = (id, label, options, more) => ({ id, label, type:'many', options, ...more });

const covered = ['cook', 'babysitter', 'nanny', 'elder'];
// Someone who needs nothing we offer goes from question 6 to question 12. Someone who skipped question 2 sees everything.
const fits = a => !a.need || covered.includes(a.need);
const fellThrough = a => ['some', 'unsure'].includes(a.missed);
const looked = a => !a.looked_where?.includes('never');
const notSaid = ['skip', 'Prefer not to say'];

export const planText = ['GharSahyogi offers a separate monthly plan for each service. You choose days and times.',
  'The team checks photo ID, address, two references and a police verification document. You approve the person and accept the terms before paying.',
  'We are gathering feedback today. We cannot confirm a price or a start date.'];

export const questions = [
  { number:'1', title:'Think about yesterday. Who handled the work at home?', fields:[
    one('work_by', '', [['household', 'Household only'], ['regular', 'Regular paid help'], ['occasional', 'Occasional paid help'], ['mix', 'A mix'], ['other', 'Other']]),
    text('work_by_other', 'Who else?', { when:a => a.work_by === 'other' }),
    long('tasks', 'Which tasks were done, and who did them?')] },
  { number:'2', title:'Which task, if any, would you most like help with in the next month?', fields:[
    long('need_words', 'In your own words'),
    one('need', 'Which is closest?', [['cook', 'Cook'], ['babysitter', 'Babysitter'], ['nanny', 'Nanny'], ['elder', 'Elder support'], ['other', 'Something else'], ['none', 'No help needed']]),
    text('need_other', 'What kind of help?', { when:a => a.need === 'other' }),
    long('need_why', 'What is the main reason?', { when:a => ['none', 'other'].includes(a.need) })] },
  { number:'3', title:'In the past 30 days, how often did your usual arrangement fall through?', fields:[
    one('missed', '', [['zero', 'Not once'], ['some', 'On some days'], ['unsure', 'Not sure']]),
    number('missed_days', 'How many days?', 30, { when:a => a.missed === 'some' }),
    long('works_well', 'What works well?', { when:a => a.missed === 'zero' }),
    long('missed_what', 'What happened last time?', { when:fellThrough }),
    long('missed_cope', 'How did you cope?', { when:fellThrough }),
    text('missed_time', 'Extra time it took', { when:fellThrough }),
    number('missed_cost', 'Extra cost (₹)', 1_000_000, { when:fellThrough })] },
  { number:'4', title:'When did you last look for someone? How did that go?', fields:[
    many('looked_where', 'Where did you look?', [['neighbour', 'Neighbour'], ['society', 'Society group'], ['agency', 'Agency'], ['app', 'App'], ['other', 'Other'], ['never', 'Never looked']], { alone:'never' }),
    text('looked_other', 'Where else?', { when:a => a.looked_where?.includes('other') }),
    text('looked_when', 'When was that?', { when:looked }),
    text('looked_time', 'How long did it take to find help?', { when:looked }),
    long('looked_outcome', 'How did it end, or why did you stop?', { when:looked })] },
  { number:'5', title:'For that task, roughly what did you pay last time?', fields:[
    one('paid', '', [['visit', 'Per visit'], ['month', 'Per month'], ['hour', 'Per hour'], ['unpaid', 'Unpaid'], ['bundled', 'Paid together with other tasks'], ['unsure', 'Not sure'], notSaid]),
    number('paid_amount', 'Amount (₹)', 1_000_000, { when:a => ['visit', 'month', 'hour'].includes(a.paid) }),
    long('paid_included', 'What was included?'),
    number('paid_visits', 'Visits per week', 50), number('paid_hours', 'Hours per visit', 24, { step:.5 })] },
  { number:'6', title:'What would make you keep or change your current arrangement?', fields:[long('keep_or_change', 'Your answer')] },
  { number:'7', title:'What exactly would you want done during a visit?', when:fits, fields:[
    long('duties', 'The duties that matter most', { hint:a => ({ cook:'For example meals, number of people, cuisine and kitchen tidy-up.', babysitter:'For example the occasion, how much notice you can give and the handover.',
      nanny:'For example regular duties and hours.', elder:'For example non-medical routines and updates to the family.' })[a.need] }),
    text('duties_beyond', 'Anything else you would hope for?')] },
  { number:'8', title:'When would you first need help, and what times would work?', when:fits, fields:[
    { id:'start', label:'Start date', type:'date' },
    many('days', 'Which days?', [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']], { days:true }),
    number('monthly_visits', 'Or only now and then: visits a month', 100),
    { id:'from', label:'From', type:'time' }, { id:'to', label:'To', type:'time' },
    one('flexible', 'Could another time work?', [['yes', 'Yes'], ['no', 'No, only this time']]),
    text('other_time', 'Which other time?', { when:a => a.flexible === 'yes' }),
    one('arrangement', 'What kind of arrangement?', [['regular', 'Regular'], ['backup', 'Backup only'], ['once', 'One occasion']]),
    text('gate', 'Gate or entry rules')] },
  { number:'9', title:'Before letting someone work in your home, what would you want to see?', when:fits, fields:[
    long('trust', 'Your answer'), long('rule_out', 'What would rule someone out?')] },
  { number:'10', title:'How would that compare with what you do today?', when:fits, intro:planText, fields:[
    one('compare', '', [['current', 'I prefer my current setup'], ['monthly', 'I prefer a monthly plan'], ['per_visit', 'I prefer to pay per visit'], ['unsure', 'Not sure']]),
    long('compare_why', 'Why?'), long('missed_expect', 'If a visit is missed, what would you expect?')] },
  { number:'11', title:'For the work and hours you described, what amount would fit your budget?', when:fits, fields:[
    one('budget', '', [['month', 'Per month'], ['visit', 'Per visit'], ['none', 'No paid option'], ['unsure', 'Not sure'], notSaid]),
    number('budget_amount', 'Amount (₹)', 1_000_000, { when:a => ['month', 'visit'].includes(a.budget) }),
    long('budget_included', 'What would have to be included at that amount?')] },
  { number:'A1', group:'A', title:'If you were away for a week, what would you expect to happen to your plan?', when:fits, fields:[
    one('away', '', [['pause', 'Pause it'], ['credit', 'Give me credit'], ['hold', 'Keep paying to hold the slot'], ['other', 'Other']]), long('away_why', 'Tell us more')] },
  { number:'A2', group:'A', title:'When did you last turn down a quote for similar work?', when:fits, fields:[
    one('declined', '', [['yes', 'I have turned one down'], ['never', 'Never']]),
    text('declined_when', 'When was that?', { when:a => a.declined === 'yes' }),
    text('declined_amount', 'How much was it, and for what period?', { when:a => a.declined === 'yes' }),
    long('declined_instead', 'What did you choose instead?', { when:a => a.declined === 'yes' })] },
  { number:'B1', group:'B', title:'Your usual person is unavailable today. What would you do?', when:fits, fields:[
    one('absent', '', [['substitute', 'Approve a substitute'], ['reschedule', 'Reschedule'], ['credit', 'Skip it for credit'], ['other', 'Other']]), long('absent_why', 'Tell us more')] },
  { number:'B2', group:'B', title:'How much notice would let you make other arrangements?', when:fits, fields:[
    text('notice', 'Notice you would need'), text('latest', 'Latest arrival that would still help'), long('backup', 'What would you need to approve a backup?')] },
  { number:'C1', group:'C', title:'If a neighbour recommended someone tomorrow, how would you decide?', when:fits, fields:[
    long('neighbour', 'Your answer'), long('platform', 'What would make you choose a platform, or hire directly?')] },
  { number:'C2', group:'C', title:'Once you know the professional, what would keep you using GharSahyogi?', when:fits, fields:[
    long('stay', 'Reason to stay'), long('leave', 'Reason to leave')] },
  { number:'12', title:'What, if anything, would you like to do next?', fields:[
    one('next', '', [['nothing', 'Nothing'], ['read', 'Read more details'], ['invitation', 'Use my own invitation QR'], ['quote', 'Request a quote when available']]),
    long('next_why', 'Main reason')] },
  { number:'13', title:'May we contact you once about that request?', when:a => a.next === 'quote', fields:[
    one('contact', '', [['yes', 'Yes'], ['no', 'No']])] }
];

export const groups = { A:'Plan design and pricing', B:'Staffing and missed visits', C:'Trust and repeat business' };
// Each home is asked one extra pair of questions, chosen by the last digit of its visit ID.
export function groupFor(visit) {
  const digit = String(visit ?? '').match(/(\d)\D*$/)?.[1];
  return digit === undefined ? null : '123'.includes(digit) ? 'A' : '456'.includes(digit) ? 'B' : 'C';
}
export const shownQuestions = (answers, group) => questions.filter(item => (!item.group || item.group === group) && (!item.when || item.when(answers)));
export const shownFields = (question, answers) => question.fields.filter(field => !field.when || field.when(answers));

// One answer as people read it.
export function answerText(field, value) {
  if (field.options) return [value].flat().map(item => field.options.find(([id]) => id === item)?.[1] ?? item).join(', ');
  return String(value);
}
