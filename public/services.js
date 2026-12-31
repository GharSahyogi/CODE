// Shared catalogue: descriptions are service scope, not availability promises.
export const services = [
  {id:'babysitting',name:'Babysitter',icon:'✳',summary:'One visit or monthly care, for ages 9 months to under 4.',
    chooseFor:'An evening out, a work trip or cover while you work',
    compare:{id:'japa-maid', text:'Is your baby under 9 months?'},
    description:'Care for one child aged 9 months to under 4 years, by the visit or by the month. It follows your routine and your instructions.',
    includes:['Play and supervision','Feeding, diaper changes and naps, following your instructions','Updates and handover to the parent or guardian'],
    excludes:['Transport or school pickup unless separately agreed','Medical care or administering medication','A second child, unless we agree it with you first. It costs extra'],
    prepare:'Tell us the child’s age range, hours needed and usual routine. Share sensitive details only through an agreed secure process.',
    keywords:'babysitting baby sitter nanny childcare children kids toddler regular occasional बच्चा बच्चे बच्चों की देखभाल बेबीसिटिंग नैनी आया'},
  {id:'japa-maid',name:'Japa maid',icon:'♡',summary:'Care for a new mother and baby, up to 9 months.',
    chooseFor:'The first months after birth, or daily help with a young baby',
    compare:{id:'babysitting', text:'Is your baby 9 months or older?'},
    description:'Non-medical help at home after a birth. Choose care for mother and baby in the first 3 months, or baby care only from 3 to 9 months.',
    includes:['Baby bathing, gentle massage, diaper changes and sleep routine','Feeding support, following your instructions','For mother and baby plans, massage and basic personal care for the mother, with her consent','Baby clothes, cleaning feeding equipment and serving meals your family has prepared'],
    excludes:['Diagnosis, treatment, nursing or giving medicine','Medical care after a birth. Ask your doctor, nurse or midwife','General household cleaning'],
    prepare:'Tell us the baby’s age or due date, the hours you need and your routine. We confirm the days, weekly day off and cover before you book.',
    keywords:'postpartum postnatal newborn mother baby infant maternity जापा मेड जच्चा बच्चा नवजात शिशु माँ डिलीवरी'},
  {id:'cooking',name:'Cooking',icon:'✳',summary:'Everyday meals, made around your needs.',
    chooseFor:'Daily or regular meals made in your own kitchen',
    description:'Meal preparation in your home, with preferences and the scope of kitchen work agreed in advance.',
    includes:['Meal preparation for your household','Agreed cuisine and dietary preferences','Tidying the immediate meal preparation area'],
    excludes:['Groceries and ingredient costs','Whole-home cleaning or medical nutrition advice'],
    prepare:'Note meal count, cuisine, household size, dietary restrictions and your preferred cooking times.',
    keywords:'cook meals food kitchen breakfast lunch dinner खाना बनाना रसोई रसोइया कुक'},
  {id:'elderly-care',name:'Elderly care',icon:'♡',summary:'Practical everyday help for an older adult.',
    chooseFor:'An older parent who needs a hand with daily routines',
    description:'Non-medical support for older adults, with a clear routine and an agreed family contact.',
    includes:['Help with bathing, grooming, dressing and personal hygiene','Help with toileting, walking and moving around','Help at meal times and with everyday routines','On plans with continence care, changing diapers or pads, washing and safe disposal','Updates to the designated family contact'],
    excludes:['Nursing, medication administration or clinical care','Emergency response or specialist mobility assistance','Diapers and other supplies, or special support, which we quote separately'],
    prepare:'Describe the non-medical tasks, hours and languages needed. Agree emergency contacts before service begins.',
    keywords:'senior companion older adults elder care बुज़ुर्ग बुज़ुर्गों की देखभाल माता पिता'}
];

export const normalizeLocality = locality => locality.trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-IN');

export const rateUnits = ['hour', 'visit', 'day', 'week', 'month'];
