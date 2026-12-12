// Shared catalogue: descriptions are service scope, not availability promises.
export const services = [
  {id:'babysitting',name:'Babysitting',icon:'✳',summary:'A helping hand for the hours you need.',
    description:'Occasional childcare built around your family’s routine, with clear duties agreed before a visit.',
    includes:['Age-appropriate play and supervision','Help with the child’s usual meal and rest routine','Updates and handover to the parent or guardian'],
    excludes:['Medical care or administering medication','Transport or school pickup unless separately agreed'],
    prepare:'Tell us the child’s age range, hours needed and usual routine. Share sensitive details only through an agreed secure process.',
    keywords:'childcare children kids occasional'},
  {id:'nanny',name:'Nanny services',icon:'⌂',summary:'Consistent support for growing families.',
    description:'Recurring childcare with duties and working hours shaped around your household.',
    includes:['Daily childcare routines','Play and age-appropriate activities','Child-related meal and routine support'],
    excludes:['Medical or clinical care','General household cleaning'],
    prepare:'Plan the days, hours and childcare duties you need. Note languages and experience that matter to your family.',
    keywords:'childcare children kids recurring regular'},
  {id:'cooking',name:'Cooking',icon:'✳',summary:'Everyday meals, made around your needs.',
    description:'Meal preparation in your home, with preferences and the scope of kitchen work agreed in advance.',
    includes:['Meal preparation for your household','Agreed cuisine and dietary preferences','Tidying the immediate meal preparation area'],
    excludes:['Groceries and ingredient costs','Whole-home cleaning or medical nutrition advice'],
    prepare:'Note meal count, cuisine, household size, dietary restrictions and your preferred cooking times.',
    keywords:'cook meals food kitchen breakfast lunch dinner'},
  {id:'elderly-care',name:'Elderly care',icon:'♡',summary:'Companionship and practical everyday help.',
    description:'Non-medical support for older adults, with a clear routine and an agreed family contact.',
    includes:['Companionship and conversation','Help with agreed everyday routines','Updates to the designated family contact'],
    excludes:['Nursing, medication administration or clinical care','Emergency response or specialist mobility assistance'],
    prepare:'Describe the non-medical tasks, hours and languages needed. Agree emergency contacts before service begins.',
    keywords:'senior companionship older adults elder care'}
];

export const normalizeLocality = locality => locality.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-IN');

export const rateUnits = ['hour', 'visit', 'day', 'week', 'month'];
