import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';

const fail = (status,message) => { throw Object.assign(new Error(message),{status}); };
export function foundingCampaign(db, transaction) {
  db.exec(`CREATE TABLE IF NOT EXISTS founding_invitations (
    id INTEGER PRIMARY KEY CHECK(id BETWEEN 1 AND 100), token TEXT NOT NULL UNIQUE,
    household_reference TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, first_scan_at TEXT, last_scan_at TEXT,
    scan_count INTEGER NOT NULL DEFAULT 0, activation_status TEXT NOT NULL DEFAULT 'not_started',
    member_id TEXT, coupon TEXT, hamper_status TEXT NOT NULL DEFAULT 'not_scheduled'
  )`);
  const get = (sql,...args) => db.prepare(sql).get(...args);
  const run = (sql,...args) => db.prepare(sql).run(...args);
  const all = sql => db.prepare(sql).all();
  const prepareBatch = () => {
    for (let id=1; id<=100; id++) run('INSERT OR IGNORE INTO founding_invitations(id,token) VALUES (?,?)',id,randomBytes(32).toString('hex'));
  };
  const origin = new URL(process.env.PUBLIC_ORIGIN || 'https://gharsahyogi.in');
  if (origin.protocol !== 'https:' && !['localhost','127.0.0.1'].includes(origin.hostname)) throw new Error('PUBLIC_ORIGIN must use HTTPS.');
  if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) throw new Error('PUBLIC_ORIGIN must be an origin without a path or credentials.');
  const link = token => origin.origin + '/founding-100#invite=' + token;
  transaction(prepareBatch);
  return async (path, body, user) => {
    if (path === '/api/founding/visit') {
      if (typeof body.token !== 'string' || !/^[a-f0-9]{64}$/.test(body.token)) fail(404,'This invitation is unavailable. Please contact the team that invited you.');
      const invite = get('SELECT id FROM founding_invitations WHERE token=? AND enabled=1',body.token);
      if (!invite) fail(404,'This invitation is unavailable. Please contact the team that invited you.');
      run(`UPDATE founding_invitations SET first_scan_at=coalesce(first_scan_at,CURRENT_TIMESTAMP),
        last_scan_at=CURRENT_TIMESTAMP,scan_count=scan_count+1 WHERE id=?`,invite.id);
      // Never expose survey references, contacts, activation credentials or other households.
      return {invited:true, benefitsStatus:'proposed', membershipStatus:'preview'};
    }
    if (!user) fail(401,'Sign in to manage invitations.');
    if (user.role !== 'admin') fail(403,'This action is unavailable for your account.');
    if (path === '/api/admin/founding/create') {
      transaction(() => {
        prepareBatch();
        run('INSERT INTO audit(actor,action,subject) VALUES (?,?,?)',user.id,'founding_batch_created',100);
      });
      return {ok:true,total:get('SELECT count(*) AS total FROM founding_invitations').total};
    }
    if (path === '/api/admin/founding/update') {
      if (!Number.isInteger(body.id) || body.id<1 || body.id>100 || typeof body.reference !== 'string' || body.reference.length>100 || typeof body.enabled !== 'boolean') fail(400,'Check the invitation details.');
      transaction(() => {
        if (!run('UPDATE founding_invitations SET household_reference=?,enabled=? WHERE id=?',body.reference.trim(),body.enabled ? 1 : 0,body.id).changes) fail(404,'Invitation unavailable.');
        run('INSERT INTO audit(actor,action,subject) VALUES (?,?,?)',user.id,'founding_invitation_updated',body.id);
      });
      return {ok:true};
    }
    if (path === '/api/admin/founding/list' || path === '/api/admin/founding/export') {
      const rows = all('SELECT * FROM founding_invitations ORDER BY id');
      const invitations = await Promise.all(rows.map(async ({token,...item}) => ({...item,url:link(token),
        ...(path.endsWith('/export') ? {qrSvg:await QRCode.toString(link(token),{type:'svg',errorCorrectionLevel:'Q',margin:4,width:300})} : {})})));
      return {invitations,benefitsStatus:'proposed',origin:origin.origin};
    }
    fail(404,'Campaign action unavailable.');
  };
}
