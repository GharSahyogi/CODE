// Shared catalogue: descriptions are service scope, not availability promises.
export const services = [
  {id:'babysitting',name:'Babysitting',icon:'✳',summary:'Occasional childcare for a few hours.',
    chooseFor:'An evening out, a work trip or a school holiday',
    compare:{id:'nanny', text:'Need someone on set days every week?'},
    description:'Occasional childcare built around your family’s routine, with clear duties agreed before a visit.',
    includes:['Play and supervision while you’re out','Help with the child’s usual meal and rest routine','Updates and handover to the parent or guardian'],
    excludes:['Transport or school pickup unless separately agreed','Medical care or administering medication'],
    prepare:'Tell us the child’s age range, hours needed and usual routine. Share sensitive details only through an agreed secure process.',
    keywords:'childcare children kids occasional बच्चा बच्चे बच्चों की देखभाल बेबीसिटिंग'},
  {id:'nanny',name:'Nanny services',icon:'⌂',summary:'Regular childcare on set days every week.',
    chooseFor:'Working hours, or daily help with a baby or toddler',
    compare:{id:'babysitting', text:'Only need a few hours now and then?'},
    description:'Recurring childcare with duties and working hours shaped around your household.',
    includes:['Daily routines such as meals, naps and getting ready for school','Play and age-appropriate activities','Child-related meal and routine support'],
    excludes:['General household cleaning','Medical or clinical care'],
    prepare:'Plan the days, hours and childcare duties you need. Note languages and experience that matter to your family.',
    keywords:'childcare children kids recurring regular बच्चा बच्चे बच्चों की देखभाल नैनी आया'},
  {id:'cooking',name:'Cooking',icon:'✳',summary:'Everyday meals, made around your needs.',
    chooseFor:'Daily or regular meals made in your own kitchen',
    description:'Meal preparation in your home, with preferences and the scope of kitchen work agreed in advance.',
    includes:['Meal preparation for your household','Agreed cuisine and dietary preferences','Tidying the immediate meal preparation area'],
    excludes:['Groceries and ingredient costs','Whole-home cleaning or medical nutrition advice'],
    prepare:'Note meal count, cuisine, household size, dietary restrictions and your preferred cooking times.',
    keywords:'cook meals food kitchen breakfast lunch dinner खाना बनाना रसोई रसोइया कुक'},
  {id:'elderly-care',name:'Elderly care',icon:'♡',summary:'Companionship and practical everyday help.',
    chooseFor:'An older parent who would like company or a hand at home',
    description:'Non-medical support for older adults, with a clear routine and an agreed family contact.',
    includes:['Companionship, conversation, walks, reading, games and hobbies','On a daily living plan, help with bathing, dressing, grooming, toileting, eating and moving around','Updates to the designated family contact'],
    excludes:['Nursing, medication administration or clinical care','Emergency response or specialist mobility assistance','Hospital and appointment visits, which are coming soon'],
    prepare:'Describe the non-medical tasks, hours and languages needed. Agree emergency contacts before service begins.',
    keywords:'senior companionship older adults elder care बुज़ुर्ग बुज़ुर्गों की देखभाल माता पिता'}
];

export const normalizeLocality = locality => locality.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-IN');

export const rateUnits = ['hour', 'visit', 'day', 'week', 'month'];
