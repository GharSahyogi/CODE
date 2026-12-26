// The household survey: what is asked, in order, and when a question is left out. The page draws it, the server checks
// answers against it and the team's list takes its labels from it, so a change here is a change everywhere.
// Based on pages 1 to 3 of the printed Founding 100 survey. Every question has 8 or 9 answers to tap and nothing to type.
// many: more than one answer fits. alone: this answer clears the others.
// Once families have answered, never reuse an id for a different meaning: saved answers keep only the ids.
const covered = ['cook', 'babysitter', 'nanny', 'elder'];
// Someone who needs nothing we offer goes from question 6 to question 12. Someone who skipped question 2 sees everything.
const fits = a => !a.need || covered.includes(a.need);
const fellThrough = a => ['d1', 'd2', 'd4', 'd6', 'd11', 'd16', 'unsure'].includes(a.missed_days);
const looked = a => !a.looked_where?.includes('never');

export const planText = ['GharSahyogi offers a separate monthly plan for each service. You choose days and times.',
  'The team checks photo ID, address, two references and a police verification document. You approve the person and accept the terms before paying.',
  'We are gathering feedback today. We cannot confirm a price or a start date.'];

export const questions = [
  { number:'1', id:'work_done_by', title:'Think about yesterday. Who handled the work at home?', many:true, options:[
    ['family', 'Only our family'], ['part_time', 'Part-time house help'], ['live_in', 'Live-in help'], ['cook', 'A cook'], ['childcare', 'A babysitter or nanny'], ['elder', 'Someone who looks after an elder'], ['sometimes', 'Help we call now and then'], ['relative', 'A relative or neighbour'], ['undone', 'Some work was left undone']] },
  { number:'2', id:'need', title:'Which task would you most like help with in the next month?', options:[
    ['cook', 'Cooking meals'], ['babysitter', 'Babysitting for a few hours'], ['nanny', 'A nanny on set days'], ['elder', 'Company or daily help for an elder'], ['cleaning', 'Cleaning or laundry'], ['errands', 'Driving or errands'], ['garden', 'Plants or pets'], ['other', 'Something else'], ['none', 'No help needed']] },
  { number:'2a', id:'no_need', title:'What is the main reason you don’t need help?', when:a => a.need === 'none', options:[
    ['manage', 'Our family manages well'], ['have', 'We already have good help'], ['cost', 'It costs too much'], ['privacy', 'We prefer our privacy'], ['trust', 'We don’t trust strangers at home'], ['bad', 'We had a bad experience'], ['little', 'There is little work'], ['later', 'Maybe later, not now'], ['other', 'Something else']] },
  { number:'3', id:'missed_days', title:'In the past 30 days, how often did your usual arrangement fall through?', options:[
    ['zero', 'Not once'], ['d1', '1 day'], ['d2', '2 to 3 days'], ['d4', '4 to 5 days'], ['d6', '6 to 10 days'], ['d11', '11 to 15 days'], ['d16', 'More than 15 days'], ['no_help', 'We have no regular help'], ['unsure', 'Not sure']] },
  { number:'3a', id:'works_well', title:'What works well in your arrangement?', many:true, when:a => a.missed_days === 'zero', options:[
    ['time', 'They come on time'], ['trust', 'We trust them'], ['quality', 'The work is good'], ['years', 'They have been with us for years'], ['price', 'The price is fair'], ['notice', 'They tell us before taking leave'], ['backup', 'We have a backup'], ['share', 'Our family shares the work'], ['other', 'Something else']] },
  { number:'3b', id:'missed_why', title:'What happened the last time it fell through?', many:true, when:fellThrough, options:[
    ['no_word', 'They didn’t come and didn’t tell us'], ['late', 'They came very late'], ['leave', 'They took leave and told us'], ['ill', 'They were unwell'], ['village', 'They went to their hometown'], ['left', 'They left the job'], ['money', 'There was a problem about money'], ['poor', 'The work was not done well'], ['other', 'Something else']] },
  { number:'3c', id:'missed_coped', title:'How did you cope that day?', many:true, when:fellThrough, options:[
    ['self', 'We did the work ourselves'], ['off', 'Someone took time off work'], ['wfh', 'Someone worked from home'], ['food', 'We ordered food or ate out'], ['relative', 'A relative or neighbour helped'], ['hired', 'We hired someone for the day'], ['extra', 'Our other help did extra work'], ['undone', 'The work was left undone'], ['other', 'Something else']] },
  { number:'3d', id:'missed_extra', title:'Roughly how much extra did that day cost you?', when:fellThrough, options:[
    ['zero', 'Nothing extra'], ['time', 'It cost time, not money'], ['r200', 'Up to ₹200'], ['r500', '₹201 to ₹500'], ['r1000', '₹501 to ₹1,000'], ['r2000', '₹1,001 to ₹2,000'], ['r5000', '₹2,001 to ₹5,000'], ['more', 'More than ₹5,000'], ['unsure', 'Not sure']] },
  { number:'4', id:'looked_where', title:'Where have you looked for help?', many:true, alone:'never', options:[
    ['neighbour', 'Asked neighbours'], ['society', 'Society WhatsApp group'], ['guard', 'Security guard or gate'], ['current', 'Asked our current help'], ['relative', 'Relatives or friends'], ['agency', 'Agency'], ['app', 'App or website'], ['social', 'Facebook or online ads'], ['never', 'Never looked']] },
  { number:'4a', id:'looked_last', title:'When did you last look for someone?', when:looked, options:[
    ['now', 'I am looking now'], ['week', 'In the past week'], ['month', 'In the past month'], ['m3', '1 to 3 months ago'], ['m6', '4 to 6 months ago'], ['m12', '7 to 12 months ago'], ['y3', '1 to 3 years ago'], ['older', 'More than 3 years ago'], ['forgot', 'I don’t remember']] },
  { number:'4b', id:'looked_result', title:'How did your search go?', many:true, when:looked, options:[
    ['quick', 'Found someone within a week'], ['weeks', 'It took a few weeks'], ['months', 'It took more than a month'], ['left', 'Found someone, but they left soon'], ['price', 'They asked for too much money'], ['trust', 'I couldn’t trust anyone I met'], ['time', 'The timings didn’t match'], ['nobody', 'Nobody was available'], ['stopped', 'I gave up']] },
  { number:'5', id:'paid_month', title:'Roughly how much do you pay in a month for that kind of help, or did you last time?', options:[
    ['zero', 'Nothing, we don’t pay for it'], ['r2000', 'Up to ₹2,000'], ['r4000', '₹2,001 to ₹4,000'], ['r7000', '₹4,001 to ₹7,000'], ['r10000', '₹7,001 to ₹10,000'], ['r15000', '₹10,001 to ₹15,000'], ['r25000', '₹15,001 to ₹25,000'], ['more', 'More than ₹25,000'], ['skip', 'Not sure, or prefer not to say']] },
  { number:'5a', id:'paid_time', title:'How much help does that pay for?', when:a => !['zero', 'skip'].includes(a.paid_month), options:[
    ['h1', 'Less than 1 hour a day'], ['h2', '1 to 2 hours a day'], ['h4', '3 to 4 hours a day'], ['h8', '5 to 8 hours a day'], ['h12', 'More than 8 hours a day'], ['live_in', 'They live with us'], ['few', 'A few visits a week'], ['called', 'Only when we call them'], ['unsure', 'Not sure']] },
  { number:'6', id:'would_change', title:'What would make you change your current arrangement?', many:true, alone:'nothing', options:[
    ['price', 'A lower price'], ['reliable', 'Someone who comes every day on time'], ['backup', 'A replacement when they are away'], ['checked', 'Proper background checks'], ['skill', 'Better quality of work'], ['times', 'Timings that suit us'], ['support', 'A company to call if something goes wrong'], ['leaves', 'If our current help leaves'], ['nothing', 'Nothing, we are happy']] },
  { number:'7 (cook)', id:'duties_cook', title:'What would you want done during a visit?', many:true, when:a => a.need === 'cook', options:[
    ['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['tiffin', 'Tiffin for school or office'], ['kids', 'Meals for children'], ['light', 'Light meals for elders'], ['prep', 'Chopping and preparation'], ['tidy', 'Tidying the kitchen after cooking'], ['guests', 'Cooking for guests']] },
  { number:'7 (babysitter)', id:'duties_babysitter', title:'What would you want done during a visit?', many:true, when:a => a.need === 'babysitter', options:[
    ['work', 'Care while we work'], ['evening', 'Care when we go out in the evening'], ['school', 'Care after school'], ['weekend', 'Care at weekends'], ['urgent', 'Care at short notice'], ['play', 'Play and activities'], ['meals', 'Feeding meals and snacks'], ['sleep', 'Naps and bedtime'], ['homework', 'Sitting with homework']] },
  { number:'7 (nanny)', id:'duties_nanny', title:'What would you want done during a visit?', many:true, when:a => a.need === 'nanny', options:[
    ['meals', 'Feeding meals and snacks'], ['bath', 'Bathing and dressing'], ['sleep', 'Naps and bedtime'], ['ready', 'Getting ready for school'], ['play', 'Play and activities'], ['homework', 'Sitting with homework'], ['food', 'Making the child’s food'], ['things', 'Keeping the child’s things tidy'], ['updates', 'Daily updates to parents']] },
  { number:'7 (elder)', id:'duties_elder', title:'What would you want done during a visit?', many:true, when:a => a.need === 'elder', options:[
    ['company', 'Company and conversation'], ['walks', 'Going for walks'], ['reading', 'Reading, games or hobbies'], ['eating', 'Help with eating'], ['bathing', 'Help with bathing and dressing'], ['moving', 'Help with moving around'], ['phone', 'Help with the phone or video calls'], ['alone', 'Being there when the family is out'], ['updates', 'Updates to the family']] },
  { number:'8', id:'start_when', title:'When would you first need help?', when:fits, options:[
    ['now', 'Right away'], ['week', 'Within a week'], ['week2', 'Within 2 weeks'], ['month', 'Within a month'], ['m3', 'In 1 to 3 months'], ['later', 'After 3 months'], ['emergency', 'Only when our usual help is away'], ['exploring', 'Just exploring for now'], ['unsure', 'Not sure']] },
  { number:'8a', id:'how_often', title:'How often would you want them to come?', when:fits, options:[
    ['daily', 'Every day'], ['mon_sat', 'Monday to Saturday'], ['mon_fri', 'Monday to Friday'], ['weekend', 'Only at weekends'], ['d3', '3 to 4 days a week'], ['d1', '1 to 2 days a week'], ['monthly', 'A few times a month'], ['once', 'For one occasion'], ['backup', 'Only as a backup']] },
  { number:'8b', id:'times', title:'What times would work?', many:true, alone:'any', when:fits, options:[
    ['t6', 'Before 8 am'], ['t8', '8 am to 11 am'], ['t11', '11 am to 1 pm'], ['t13', '1 pm to 4 pm'], ['t16', '4 pm to 7 pm'], ['t19', '7 pm to 10 pm'], ['night', 'Overnight'], ['day', 'The whole day'], ['any', 'Any time, we are flexible']] },
  { number:'8c', id:'entry_rules', title:'What does your society ask for before helpers can enter?', many:true, when:fits, options:[
    ['police', 'Police verification'], ['id', 'A copy of their ID'], ['pass', 'A society pass or card'], ['app', 'Approval in a gate app'], ['call', 'The guard calls us each time'], ['register', 'Signing a register'], ['hours', 'Entry only at fixed hours'], ['none', 'No rules'], ['unsure', 'Not sure']] },
  { number:'9', id:'want_to_see', title:'Before letting someone work in your home, what would you want to see?', many:true, when:fits, options:[
    ['id', 'Photo ID'], ['address', 'Proof of address'], ['police', 'Police verification'], ['refs', 'References from other families'], ['meet', 'Meeting them in person'], ['trial', 'A trial day'], ['experience', 'Years of experience'], ['neighbour', 'A neighbour’s recommendation'], ['language', 'That they speak our language']] },
  { number:'9a', id:'ruled_out', title:'What would make you say no to someone?', many:true, when:fits, options:[
    ['unchecked', 'No police verification'], ['refs', 'A bad reference'], ['late', 'Coming late'], ['absent', 'Taking too many days off'], ['hygiene', 'Poor hygiene'], ['rude', 'Rude behaviour'], ['phone', 'Using the phone during work'], ['advance', 'Asking for money in advance'], ['smoking', 'Smoking or drinking']] },
  { number:'10', id:'plan_view', title:'How does that compare with what you do today?', when:fits, intro:planText, options:[
    ['monthly', 'I would choose the monthly plan'], ['trial', 'I would try it for one month first'], ['visit', 'I would rather pay per visit'], ['hour', 'I would rather pay per hour'], ['backup', 'I would use it only as a backup'], ['direct', 'I would rather hire directly'], ['current', 'I prefer what I have now'], ['price', 'It depends on the price'], ['unsure', 'Not sure']] },
  { number:'10a', id:'visit_missed', title:'If a visit is missed, what would you expect?', many:true, when:fits, options:[
    ['same', 'Someone else the same day'], ['next', 'Someone else the next day'], ['extra', 'An extra visit later'], ['refund', 'Money back for that day'], ['credit', 'Money off the next month'], ['call', 'A call before the visit time'], ['choice', 'A choice of what happens'], ['stop', 'To be able to stop the plan'], ['fine', 'Nothing, if I am told in time']] },
  { number:'11', id:'budget_month', title:'For the help you described, what monthly amount would fit your budget?', when:fits, options:[
    ['none', 'I would not pay for this'], ['r2000', 'Up to ₹2,000'], ['r4000', '₹2,001 to ₹4,000'], ['r7000', '₹4,001 to ₹7,000'], ['r10000', '₹7,001 to ₹10,000'], ['r15000', '₹10,001 to ₹15,000'], ['r25000', '₹15,001 to ₹25,000'], ['more', 'More than ₹25,000'], ['skip', 'Not sure, or prefer not to say']] },
  { number:'11a', id:'budget_includes', title:'What should be included in that amount?', many:true, when:fits, options:[
    ['replacement', 'A replacement when they are away'], ['checks', 'Background checks'], ['days', 'Work on Sundays and holidays'], ['change', 'Changing the person if we ask'], ['pause', 'Pausing when we travel'], ['support', 'Someone to call for help'], ['tax', 'All taxes and charges'], ['extra', 'A little extra time when needed'], ['unsure', 'Not sure']] },
  { number:'A1', id:'away_week', title:'If you were away for a week, what would you expect to happen to your plan?', group:'A', when:fits, options:[
    ['pause', 'Pause it and pay nothing'], ['credit', 'Take the days off next month’s price'], ['extend', 'Add the days to the end'], ['refund', 'Give the money back'], ['half', 'Pay half to keep the same person'], ['full', 'Pay in full to keep the same person'], ['later', 'Use those visits on other days'], ['cancel', 'Cancel it and start again later'], ['unsure', 'Not sure']] },
  { number:'A2', id:'quote_refused', title:'If you have ever said no to a price for this kind of help, why?', many:true, alone:'never', group:'A', when:fits, options:[
    ['high', 'The price was too high'], ['fee', 'The agency fee was too high'], ['advance', 'They wanted money in advance'], ['hours', 'Too few hours for the price'], ['time', 'The timings didn’t match'], ['trust', 'I didn’t trust them'], ['cheaper', 'I found someone cheaper'], ['self', 'We decided to manage ourselves'], ['never', 'I have never said no']] },
  { number:'B1', id:'absent_today', title:'Your usual person is unavailable today. What would you do?', group:'B', when:fits, options:[
    ['approve', 'Take a replacement I have approved'], ['anyone', 'Take any checked replacement'], ['later', 'Move the visit to later today'], ['tomorrow', 'Move the visit to another day'], ['credit', 'Skip it and get money off'], ['self', 'Do the work ourselves'], ['relative', 'Ask a relative or neighbour'], ['food', 'Use another service for the day'], ['unsure', 'Not sure']] },
  { number:'B2', id:'notice_needed', title:'How much notice would let you make other arrangements?', group:'B', when:fits, options:[
    ['h1', 'Less than 1 hour'], ['h2', '1 to 2 hours'], ['h4', '3 to 4 hours'], ['half', 'Half a day'], ['evening', 'The evening before'], ['d1', 'One full day'], ['d2', '2 to 3 days'], ['week', 'A week'], ['unsure', 'Not sure']] },
  { number:'B2a', id:'backup_needs', title:'What would you need before accepting a replacement?', many:true, alone:'never', group:'B', when:fits, options:[
    ['photo', 'Their name and photo'], ['checks', 'Proof that they are checked'], ['call', 'A phone call with them'], ['met', 'To have met them before'], ['rating', 'What other families say'], ['briefed', 'That they know our routine'], ['price', 'No extra cost'], ['team', 'A call from your team'], ['never', 'I would not accept a replacement']] },
  { number:'C1', id:'neighbour_pick', title:'If a neighbour recommended someone tomorrow, how would you decide?', many:true, group:'C', when:fits, options:[
    ['hire', 'Hire them straight away'], ['meet', 'Meet them first'], ['trial', 'Try them for a few days'], ['id', 'Check their ID'], ['police', 'Get police verification done'], ['price', 'Compare the price'], ['others', 'Ask other families too'], ['family', 'Decide with my family'], ['unsure', 'Not sure']] },
  { number:'C1a', id:'platform_why', title:'What would make you choose a company instead of hiring directly?', many:true, alone:'direct', group:'C', when:fits, options:[
    ['checks', 'They check people properly'], ['backup', 'They send a replacement'], ['fast', 'They find someone faster'], ['price', 'The price is clear'], ['problems', 'They sort out problems'], ['terms', 'Terms are written down'], ['leave', 'It is easy to stop'], ['receipt', 'I get proper receipts'], ['direct', 'I would still hire directly']] },
  { number:'C2', id:'stay_why', title:'Once you know the professional, what would keep you using GharSahyogi?', many:true, alone:'nothing', group:'C', when:fits, options:[
    ['backup', 'A replacement when they are away'], ['checks', 'Checks that are kept up to date'], ['support', 'Quick help with problems'], ['price', 'A fair price'], ['pay', 'Simple payments and receipts'], ['flexible', 'Easy changes to days and times'], ['more', 'Other services from one place'], ['members', 'Benefits for regular members'], ['nothing', 'Nothing, I would hire directly']] },
  { number:'C2a', id:'leave_why', title:'What would make you stop using GharSahyogi?', many:true, group:'C', when:fits, options:[
    ['price', 'The price goes up'], ['people', 'The person keeps changing'], ['missed', 'Missed visits'], ['slow', 'Slow answers from the team'], ['quality', 'Poor quality of work'], ['hidden', 'Hidden charges'], ['safety', 'A safety concern'], ['rigid', 'Not being able to pause or change'], ['need', 'We no longer need help']] },
  { number:'12', id:'next_step', title:'What would you like to do next?', options:[
    ['nothing', 'Nothing for now'], ['read', 'Read more about the services'], ['invitation', 'Use my own invitation QR'], ['quote', 'Get a price when available'], ['area', 'Hear when you start in my society'], ['talk', 'Talk to your team'], ['family', 'Discuss it with my family'], ['later', 'Decide later']] },
  { number:'13', id:'contact_how', title:'May we contact you once about that? Choose how.', when:a => ['quote', 'area', 'talk'].includes(a.next_step), options:[
    ['no', 'No, please don’t contact me'], ['whatsapp', 'Yes, on WhatsApp'], ['sms', 'Yes, by SMS'], ['email', 'Yes, by email'], ['morning', 'Yes, call in the morning'], ['afternoon', 'Yes, call in the afternoon'], ['evening', 'Yes, call in the evening'], ['weekend', 'Yes, call at the weekend']] }
];

export const groups = { A:'Plan design and pricing', B:'Staffing and missed visits', C:'Trust and repeat business' };
// Each home is asked one extra set of questions, chosen by the last digit of its visit ID.
export function groupFor(visit) {
  const digit = String(visit ?? '').match(/(\d)\D*$/)?.[1];
  return digit === undefined ? null : '123'.includes(digit) ? 'A' : '456'.includes(digit) ? 'B' : 'C';
}
export const shownQuestions = (answers, group) => questions.filter(item => (!item.group || item.group === group) && (!item.when || item.when(answers)));

// One answer as people read it.
export const answerText = (question, value) => [value].flat().map(id => question.options.find(([known]) => known === id)?.[1] ?? id).join(', ');
