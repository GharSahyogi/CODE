// The second household survey, at /survey-2, as printed: one path for homes that have hired someone before and another for
// those that never have. It works like survey-questions.js, and its answers are kept apart from the first survey's.
// open: people answer in their own words, so there is nothing to choose. unnumbered: printed without a number.
const hired = a => a.ever_hired === 'yes';
const never = a => a.ever_hired === 'no';

export const secondQuestions = [
  { number:'2', id:'age_group', title:'Which age group do you belong to?', options:[
    ['under25', 'Below 25'], ['a25', '25–35'], ['a36', '36–45'], ['a46', '46–60'], ['over60', 'Above 60']] },
  { number:'3', id:'family_size', title:'How many members are there in your family?', options:[
    ['m2', '1–2'], ['m4', '3–4'], ['m6', '5–6'], ['more', 'More than 6']] },
  { number:'4', id:'family_includes', title:'Does your family include any of the following?', many:true, alone:'none', options:[
    ['children', 'Children'], ['elders', 'Elderly members'], ['expecting', 'Expecting mother'], ['newborn', 'Newborn baby'], ['none', 'None of these']] },
  { number:'5', id:'ever_hired', title:'Have you ever hired or booked any household service professional?', options:[
    ['yes', 'Yes'], ['no', 'No']] },

  { number:'6A', id:'hired_services', title:'Which services have you hired?', many:true, when:hired, options:[
    ['cook', 'Cook'], ['helper', 'Domestic helper'], ['babysitter', 'Babysitter'], ['nanny', 'Nanny'], ['postpartum', 'Pregnancy or postpartum support'], ['elder', 'Elderly caregiver']] },
  { number:'7A', id:'found_through', title:'Where did you find or hire them?', when:hired, options:[
    ['friends', 'Friends or relatives'], ['neighbours', 'Neighbours or references'], ['agency', 'Local agency'], ['online', 'Online platform'], ['other', 'Other']] },
  { number:'8A', id:'experience', title:'How was your overall experience?', when:hired, options:[
    ['very_good', 'Very good'], ['good', 'Good'], ['average', 'Average'], ['poor', 'Poor']] },
  { number:'9A', id:'challenges', title:'What challenges did you face?', many:true, alone:'none', when:hired, options:[
    ['trust', 'Trust and safety'], ['charges', 'High charges'], ['experience', 'Lack of experience'], ['unavailable', 'Unavailability'], ['reliability', 'Reliability issues'], ['none', 'No major problems']] },
  { number:'10A', id:'paid', title:'Approximately how much did you pay for the service?', when:hired, options:[
    ['under5000', 'Below ₹5,000'], ['p5000', '₹5,000–₹10,000'], ['p10000', '₹10,000–₹15,000'], ['over15000', 'Above ₹15,000'], ['depends', 'Depends on the service']] },

  { number:'6B', id:'manages_by', title:'How do you currently manage household responsibilities?', when:never, options:[
    ['family', 'Family members'], ['helper', 'Existing domestic helper'], ['relatives', 'Relatives or neighbours'], ['ourselves', 'Manage everything ourselves'], ['other', 'Other']] },
  { number:'7B', id:'never_why', title:'What is the main reason you have never hired a professional?', when:never, options:[
    ['not_needed', 'Never needed one'], ['trust', 'Trust issues'], ['expensive', 'Services are expensive'], ['where', 'Don’t know where to find someone'], ['ourselves', 'Prefer managing things ourselves']] },
  { number:'8B', id:'would_look', title:'If you needed someone in the future, where would you look?', when:never, options:[
    ['friends', 'Friends or relatives'], ['neighbours', 'Neighbours'], ['agencies', 'Local agencies'], ['online', 'Online platforms'], ['unsure', 'Not sure']] },
  { number:'9B', id:'verified_helps', title:'Would verified and experienced professionals make you more comfortable hiring someone?', when:never, options:[
    ['yes', 'Yes'], ['maybe', 'Maybe'], ['no', 'No']] },

  { number:'11', id:'useful_support', title:'Which services might be useful for your family?', many:true, options:[
    ['cooking', 'Cooking services'], ['babysitting', 'Babysitting'], ['nanny', 'Nanny services'], ['postpartum', 'Pregnancy and postpartum support'], ['companionship', 'Elderly companionship'], ['daily_living', 'Daily living assistance'], ['hospital', 'Hospital and appointment assistance']] },
  { number:'12', id:'how_often', title:'How often might you need these services?', options:[
    ['occasionally', 'Occasionally'], ['weekly', 'Weekly'], ['daily', 'Daily'], ['monthly', 'Monthly'], ['required', 'Only when required'], ['unsure', 'Not sure']] },
  { number:'13', id:'matters_most', title:'What matters most when choosing a service professional?', many:true, most:2, options:[
    ['trust', 'Trust and background verification'], ['experience', 'Experience'], ['price', 'Affordable pricing'], ['reliability', 'Reliability'], ['reviews', 'Reviews and recommendations']] },
  { number:'14', id:'booking_type', title:'What type of booking would you prefer?', options:[
    ['hourly', 'Hourly'], ['h2', '2–4 hours'], ['h6', '6–8 hours'], ['monthly', 'Monthly arrangement'], ['depends', 'Depends on the service']] },
  { number:'15', id:'would_consider', title:'Would you consider using a platform that connects you with reliable professionals for household and family-support services?', options:[
    ['definitely', 'Definitely'], ['maybe', 'Maybe'], ['more', 'Would like to know more'], ['needed', 'Only when needed'], ['no', 'Not interested']] },

  { number:'interest', unnumbered:true, id:'interest', title:'Would you be interested in exploring GharSahyogi when it becomes available in your area?',
    intro:['GharSahyogi is a platform being built to make finding reliable household and family-support professionals easier. Our planned services include cooking services, babysitting, nanny services, pregnancy and postpartum support, and elderly care.'], options:[
    ['yes', 'Yes, definitely'], ['more', 'I would like to know more'], ['future', 'Maybe in the future'], ['no', 'Not interested at the moment']] },

  { number:'16', id:'biggest_problem', title:'In your opinion, what is the biggest problem families face when finding household or care services?', open:true, options:[],
    intro:['We would love to hear your honest opinion. There are no right or wrong answers.'] },
  { number:'17', id:'would_trust', title:'What would you expect from a platform like GharSahyogi to make you trust and use its services?', open:true, options:[] },
  { number:'18', id:'suggestions', title:'Do you have any suggestions or services you would like us to introduce?', open:true, options:[] }
];
