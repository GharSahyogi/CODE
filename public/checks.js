// The checks a professional must pass before our team can approve them.
// Shared by the server rules and every screen. Remove an entry to stop requiring that check,
// and update the public wording in homepage.mjs, public-pages.mjs and catalogue-view.js to match.
export const checks = [
  {id:'identity', name:'Photo ID', done:'Photo ID seen',
    guide:'See the original document and match the photo and name to the person, face to face or on a video call.',
    bring:'An original photo ID, such as a passport, voter ID or driving licence',
    methods:['Passport','Voter ID','Driving licence','Aadhaar card','PAN card']},
  {id:'address', name:'Home address', done:'Home address confirmed',
    guide:'Confirm where they live now, not only the address printed on their ID.',
    bring:'Proof of where you live now, such as a utility bill or rent agreement',
    methods:['Visited the address','Saw an original document']},
  {id:'references', name:'References', done:'Two references contacted',
    guide:'Find the phone numbers yourself where you can. Ask about dates, duties and whether they would hire this person again.',
    bring:'Two people we can call, at least one of them a past employer',
    methods:['Two past employers','One past employer and one other reference']},
  {id:'police', name:'Police verification', done:'Police verification seen',
    guide:'See the original and check the name matches their photo ID. It must be renewed a year after it was issued.',
    bring:'A police verification or clearance certificate from the last 12 months',
    methods:['Police clearance certificate','Police verification report'], days:365}
];
export const checkIds = checks.map(check => check.id);

// passed, problem, expired or needed
export function checkState(record, now = Date.now()) {
  if (!record) return 'needed';
  if (record.outcome === 'problem') return 'problem';
  return record.expires_at && record.expires_at <= now ? 'expired' : 'passed';
}
export const checksLeft = (records = [], now = Date.now()) =>
  checks.filter(check => checkState(records.find(item => item.kind === check.id), now) !== 'passed');
