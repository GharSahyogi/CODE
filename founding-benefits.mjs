// Membership and the numbered card are part of enrollment itself.
const core = [
  {title:'Complimentary lifetime membership', description:'Your household keeps its Founding 100 membership without a renewal fee.'},
  {title:'Personal membership card', description:'Your physical card carries the same GS number as your digital card.'}
].map(item => ({...item, status:'confirmed'}));

const defaults = [
  [1, 'Seven days of early access', 'Explore available services seven days before public launch in your area.', 'confirmed'],
  [2, 'Priority matching', 'Our team gives your request priority when matching professionals to your schedule and locality.', 'confirmed'],
  [3, 'Replacement assistance', 'If your usual professional is unavailable, our team prioritises your request for a replacement. Availability varies.', 'confirmed'],
  [4, 'Welcome hamper', 'Your family will receive a welcome hamper after launch. Delivery dates will be shared separately.', 'confirmed'],
  [5, 'Member offers', 'Your household will have access to future Founding 100 offers. Each offer will have its own terms.', 'confirmed'],
  [6, '20% lifetime subscription discount', 'Eligibility, limits and start date are under review. No discount applies yet.', 'proposed']
];

export function foundingBenefits(db, transaction, fail) {
  db.exec(`CREATE TABLE IF NOT EXISTS founding_benefits (
    id INTEGER PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('confirmed','proposed','hidden')),
    revision INTEGER NOT NULL DEFAULT 1
  )`);
  const seed = db.prepare('INSERT OR IGNORE INTO founding_benefits(id,title,description,status) VALUES (?,?,?,?)');
  transaction(() => { for (const row of defaults) seed.run(...row); });

  function published() {
    const benefits = [...core, ...db.prepare("SELECT title,description,status FROM founding_benefits WHERE status!='hidden' ORDER BY id").all()];
    return {benefits, benefitsStatus: benefits.some(b => b.status === 'proposed') ? 'mixed' : 'confirmed'};
  }

  function save(body, actor) {
    const {id, revision, status} = body;
    const title = typeof body.title === 'string' ? body.title.trim() : '';
    const description = typeof body.description === 'string' ? body.description.trim() : '';
    if (!title || title.length > 80 || !description || description.length > 400 ||
        !['confirmed','proposed','hidden'].includes(status)) fail(400, 'Check the title, description and publication status.');
    if (id !== undefined && (!Number.isSafeInteger(id) || !Number.isSafeInteger(revision))) fail(400, 'Invalid benefit or revision.');
    return transaction(() => {
      let key = id;
      if (id === undefined) {
        key = db.prepare('INSERT INTO founding_benefits(title,description,status) VALUES (?,?,?)').run(title,description,status).lastInsertRowid;
      } else {
        const result = db.prepare(`UPDATE founding_benefits SET title=?, description=?, status=?, revision=revision+1
          WHERE id=? AND revision=?`).run(title,description,status,id,revision);
        if (!result.changes) fail(409, 'This benefit has changed. Reopen Founding 100 before editing it again.');
      }
      db.prepare('INSERT INTO audit(actor,action,subject) VALUES (?,?,?)').run(actor,'founding_benefit_saved',key);
      return {benefit:db.prepare('SELECT * FROM founding_benefits WHERE id=?').get(key)};
    });
  }

  return {published, save, list:() => db.prepare('SELECT * FROM founding_benefits ORDER BY id').all()};
}
