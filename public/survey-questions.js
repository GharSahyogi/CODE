// The household survey: the 15 questions, in order. The page draws them, the server checks answers against them and the
// team's list takes its labels from them, so a change here is a change everywhere.
// many: more than one answer fits. The others have one true answer, such as an age group.
// Under every question people can also write something in their own words (notes, up to noteLength letters).
// most: how many at the most. alone: this answer clears the others.
// Once families have answered, never reuse an id for a different meaning: saved answers keep only the ids.
// The questions asked before 26 December 2026 are in survey-earlier.js, so their answers can still be read.
export const aboutText = ['GharSahyogi is being developed as a family-support platform that aims to connect households with reliable, verified professionals for cooking services, babysitting, nanny services, pregnancy and postpartum support, and elderly care.'];

// Asked on the opening page, before anything else. Everyone goes on, wherever they live: the team compares cities afterwards.
export const city = { id:'city', title:'Where do you live?', options:[
  ['gurugram', 'Gurugram'], ['delhi', 'Delhi'], ['noida', 'Noida or Greater Noida'], ['ghaziabad', 'Ghaziabad'], ['faridabad', 'Faridabad'], ['other', 'Another city or town']] };
export const questions = [
  { number:'1', id:'age_group', title:'Which age group do you belong to?', options:[
    ['under25', 'Below 25'], ['a25', '25–35'], ['a36', '36–45'], ['a46', '46–60'], ['over60', 'Above 60']] },
  { number:'2', id:'household_size', title:'How many members are there in your household?', options:[
    ['m2', '1–2'], ['m4', '3–4'], ['m6', '5–6'], ['more', 'More than 6']] },
  { number:'3', id:'family_includes', title:'Does your family currently include any of the following?', many:true, alone:'none', options:[
    ['children', 'Children below 12 years'], ['elders', 'Elderly members (60+)'], ['expecting', 'Expecting mother'], ['newborn', 'Mother with a newborn baby'], ['none', 'None of the above']] },
  { number:'4', id:'managed_by', title:'Who usually manages cooking and care responsibilities at home?', many:true, alone:'na', options:[
    ['family', 'Family members'], ['helper', 'Domestic helper/caregiver'], ['cook', 'Cook or cooking helper'], ['relatives', 'Relatives or neighbours'], ['mix', 'A combination'], ['na', 'Not applicable']] },
  { number:'5', id:'hires_now', title:'Do you currently hire any domestic helper, cook or caregiver?', many:true, alone:'no', options:[
    ['full_time', 'Yes, full-time'], ['part_time', 'Yes, part-time'], ['occasionally', 'Occasionally'], ['no', 'No']] },
  { number:'6', id:'finds_through', title:'Where do you usually find or hire domestic helpers, cooks or caregivers?', many:true, alone:'na', options:[
    ['friends', 'Friends or relatives'], ['neighbours', 'Neighbours or local references'], ['agencies', 'Placement agencies'], ['online', 'Online platforms'], ['other', 'Other'], ['na', 'Not applicable, I do not hire anyone']] },
  { number:'7', id:'ever_hired', title:'Have you ever hired a cook, babysitter, nanny or elderly caregiver?', options:[
    ['yes', 'Yes'], ['no', 'No']] },
  { number:'8', id:'hired_experience', title:'How was your experience with the person or service provider?', many:true, when:a => a.ever_hired === 'yes', options:[
    ['very_good', 'Very good'], ['good', 'Good'], ['average', 'Average'], ['poor', 'Poor']] },
  { number:'9', id:'challenge', title:'What are the biggest challenges you face when looking for household or care support?', many:true, alone:'none', options:[
    ['trust', 'Finding someone trustworthy'], ['charges', 'High service charges'], ['skills', 'Lack of experience or skills'], ['unavailable', 'Unavailability'], ['reliability', 'Reliability or punctuality'], ['none', 'No major challenge / Have not looked for support']] },
  { number:'10', id:'matters_most', title:'What matters most when choosing a cook, helper or caregiver?', many:true, most:2, options:[
    ['safety', 'Background verification and safety'], ['skills', 'Experience and skills'], ['price', 'Affordable pricing'], ['reviews', 'Reviews or recommendations'], ['reliability', 'Reliability and punctuality']] },
  { number:'11', id:'useful_support', title:'Which type of support might be useful for your household?', many:true, alone:'none', options:[
    ['cooking', 'Cooking services'], ['babysitting', 'Occasional babysitting'], ['nanny', 'Regular nanny services'], ['postpartum', 'Pregnancy and postpartum support'], ['companionship', 'Elderly companionship'], ['daily_living', 'Daily living assistance for elderly members'], ['hospital', 'Hospital or appointment assistance'], ['none', 'None currently']] },
  { number:'12', id:'support_often', title:'How often might your household need such support?', many:true, alone:'unsure', options:[
    ['occasionally', 'Occasionally'], ['weekly', 'A few times a week'], ['daily', 'Daily'], ['long_term', 'Monthly or long-term'], ['needed', 'Only when needed'], ['unsure', 'Not sure']] },
  { number:'13', id:'arrangement_type', title:'What type of service arrangement would you prefer?', many:true, options:[
    ['hourly', 'Hourly booking'], ['h2', '2–4 hours'], ['h6', '6–8 hours'], ['monthly', 'Regular monthly arrangement'], ['depends', 'Depends on the requirement']] },
  { number:'14', id:'visit_budget', title:'What budget would you generally consider reasonable for a short household or care visit (2–4 hours)?', many:true, options:[
    ['under500', 'Below ₹500'], ['b500', '₹500–₹750'], ['b751', '₹751–₹1,000'], ['over1000', 'Above ₹1,000'], ['depends', 'Depends on the type of service']] },
  { number:'15', id:'would_use', title:'If a platform like GharSahyogi were available in your area, would you consider using it?', intro:aboutText, options:[
    ['yes', 'Yes, definitely'], ['maybe', 'Maybe, I would like to know more'], ['needed', 'Only when I need support'], ['no', 'Not interested at the moment']] }
];
export const noteLength = 300;
export const openLength = 1000; // For a question answered only in words.
export const mostWords = question => question.open ? openLength : noteLength;
export const shownQuestions = (answers, list = questions) => list.filter(item => !item.when || item.when(answers));

export const everyQuestion = [city, ...questions];
export const heading = ({ number, title, unnumbered }) => number && !unnumbered ? `${number}. ${title}` : title;

// One answer as people read it.
export const answerText = (question, value) => [value].flat().map(id => question.options.find(([known]) => known === id)?.[1] ?? id).join(', ');
