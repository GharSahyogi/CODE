import { foundingBenefits } from './founding-benefits.mjs';
import { randomBytes } from 'node:crypto';
import QRCode from 'qrcode';
import { emailOf } from './src/auth.mjs';
import { validEmail } from './src/validation.mjs';

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const COUPON_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const HAMPER_STATES = new Set(['not_scheduled', 'card_printed', 'dispatched', 'delivered']);

// A place is taken once a family has claimed it, or the team has added one to it.
const taken = '(family_id IS NOT NULL OR added_name IS NOT NULL)';

function makeCoupon(id, existing = '') {
  const prefix = `GS${String(id).padStart(3, '0')}-`;
  let code = '';
  do {
    const bytes = randomBytes(8);
    code = prefix + [...bytes].map(b => COUPON_CHARS[b % COUPON_CHARS.length]).join('');
  } while (code === existing);
  return code;
}

export function foundingCampaign(db, transaction) {
  // The schema comes from src/migrations.mjs ("founding 100 campaign tables").
  const get = (sql, ...args) => db.prepare(sql).get(...args);
  const run = (sql, ...args) => db.prepare(sql).run(...args);
  const all = (sql, ...args) => db.prepare(sql).all(...args);

  const prepareBatch = () => {
    for (let id = 1; id <= 100; id++) {
      run(
        'INSERT OR IGNORE INTO founding_invitations(id, token, invite_coupon) VALUES (?, ?, ?)',
        id,
        randomBytes(32).toString('hex'),
        makeCoupon(id)
      );
    }
    const missingCoupons = all('SELECT id FROM founding_invitations WHERE invite_coupon IS NULL');
    for (const row of missingCoupons) {
      run('UPDATE founding_invitations SET invite_coupon=? WHERE id=? AND invite_coupon IS NULL', makeCoupon(row.id), row.id);
    }
  };

  const origin = new URL(process.env.PUBLIC_ORIGIN || 'https://gharsahyogi.in');
  if (origin.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(origin.hostname)) {
    throw new Error('PUBLIC_ORIGIN must use HTTPS.');
  }
  if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
    throw new Error('PUBLIC_ORIGIN must be an origin without a path or credentials.');
  }
  const link = token => origin.origin + '/founding-100#invite=' + token;
  transaction(prepareBatch);
  const benefits = foundingBenefits(db, transaction, fail);

  function claim(body, user, membershipOnly = false) {
    if (!user) fail(401, 'Sign in to claim your membership.');
    if (user.role !== 'family') fail(403, 'Founding membership is for family accounts.');
    const owned = () => get(
      `SELECT member_id, activation_status, locality, coupon, invite_coupon, coupon_used_at, hamper_status, enrolled_at
       FROM founding_invitations WHERE family_id=?`,
      user.id
    ) || null;
    const membership = owned();
    if (membershipOnly || membership) return {membership, name:user.name, ...(membership ? benefits.published() : {})};

    const rawToken = typeof body.token === 'string' ? body.token.trim() : '';
    const rawCoupon = typeof body.coupon === 'string' ? body.coupon.trim().toUpperCase() : '';
    const hasValidToken = /^[a-f0-9]{64}$/.test(rawToken);
    const hasValidCoupon = /^GS[0-9]{3}-[A-Z2-9]{4,8}$/.test(rawCoupon);

    if (!hasValidToken) {
      fail(400, 'Scan your Founding 100 invitation QR code to enroll.');
    }
    if (!hasValidCoupon) {
      fail(400, 'Enter the valid invitation coupon code printed on your Founding 100 card.');
    }
    if (typeof body.mobile !== 'string' || !/^[6-9][0-9]{9}$/.test(body.mobile) ||
      typeof body.locality !== 'string' || !body.locality.trim() || body.locality.length > 100) {
      fail(400, 'Enter a valid 10-digit Indian mobile number and locality.');
    }

    if (get(`SELECT id FROM founding_invitations WHERE mobile=? AND token<>? AND ${taken}`, body.mobile, rawToken)) {
      fail(409, 'This mobile number is already associated with a founding membership. Sign in to the original family account.');
    }

    const invite = get('SELECT id, family_id, enabled, invite_coupon, coupon_used_at, added_name, added_email, mobile FROM founding_invitations WHERE token=?', rawToken);

    if (!invite || !invite.enabled) {
      fail(409, 'This invitation is unavailable or disabled.');
    }
    if (invite.family_id) {
      fail(409, 'This invitation slot has already been claimed.');
    }
    if (invite.coupon_used_at) {
      fail(409, 'This coupon code has already been used. Contact the GharSahyogi team if it needs to be reset.');
    }
    if (invite.invite_coupon !== rawCoupon) {
      fail(400, 'That coupon code does not match this Founding 100 invitation. Check your printed card.');
    }

    // The team gave this place to someone, so the card alone is not enough.
    if (invite.added_name && invite.mobile !== body.mobile && !(invite.added_email && invite.added_email === get('SELECT email FROM users WHERE id=?', user.id)?.email)) {
      fail(409, 'Our team is keeping this place for a family. Use the mobile number or email you gave us, or ask our team.');
    }

    const memberId = 'GS-' + String(invite.id).padStart(3, '0');
    const updated = run(
      `UPDATE founding_invitations
       SET family_id=?, mobile=?, locality=?, member_id=?, activation_status='enrolled',
           coupon=invite_coupon, coupon_used_at=CURRENT_TIMESTAMP, enrolled_at=CURRENT_TIMESTAMP
       WHERE id=? AND family_id IS NULL AND coupon_used_at IS NULL`,
      user.id,
      body.mobile,
      body.locality.trim(),
      memberId,
      invite.id
    );
    if (!updated.changes) {
      fail(409, 'This invitation is unavailable or has already been claimed.');
    }
    run('INSERT INTO audit(actor, action, subject) VALUES (?, ?, ?)', user.id, 'founding_family_enrolled', invite.id);
    return { membership: owned(), name: user.name, ...benefits.published() };
  }

  async function handle(path, body, user) {
    if (path === '/api/founding/membership') return claim(body, user, true);
    if (path === '/api/founding/claim') return transaction(() => claim(body, user));

    if (path === '/api/founding/visit') {
      if (typeof body.token !== 'string' || !/^[a-f0-9]{64}$/.test(body.token)) {
        fail(404, 'This invitation is unavailable. Please contact the team that invited you.');
      }
      const invite = get('SELECT id FROM founding_invitations WHERE token=? AND enabled=1', body.token);
      if (!invite) {
        fail(404, 'This invitation is unavailable. Please contact the team that invited you.');
      }
      run(
        `UPDATE founding_invitations SET first_scan_at=coalesce(first_scan_at, CURRENT_TIMESTAMP),
         last_scan_at=CURRENT_TIMESTAMP, scan_count=scan_count+1 WHERE id=?`,
        invite.id
      );
      // Never expose survey references, contacts, activation credentials or other households.
      return { invited: true, ...benefits.published(), membershipStatus: 'preview' };
    }

    if (!user) fail(401, 'Sign in to manage invitations.');
    if (user.role !== 'admin') fail(403, 'This action is unavailable for your account.');

    if (path === '/api/admin/founding/benefits') return {benefits: benefits.list()};
    if (path === '/api/admin/founding/benefits/save') return benefits.save(body, user.id);

    if (path === '/api/admin/founding/create') {
      transaction(() => {
        prepareBatch();
        run('INSERT INTO audit(actor, action, subject) VALUES (?, ?, ?)', user.id, 'founding_batch_created', 100);
      });
      return { ok: true, total: get('SELECT count(*) AS total FROM founding_invitations').total };
    }

    if (path === '/api/admin/founding/update') {
      if (!Number.isInteger(body.id) || body.id < 1 || body.id > 100 ||
          typeof body.reference !== 'string' || body.reference.length > 100 || typeof body.enabled !== 'boolean') {
        fail(400, 'Check the invitation details.');
      }
      const hamper = body.hamper_status;
      if (hamper !== undefined && !HAMPER_STATES.has(hamper)) {
        fail(400, 'Invalid card/hamper delivery status.');
      }
      transaction(() => {
        const result = hamper !== undefined
          ? run('UPDATE founding_invitations SET household_reference=?, enabled=?, hamper_status=? WHERE id=?',
            body.reference.trim(), body.enabled ? 1 : 0, hamper, body.id)
          : run('UPDATE founding_invitations SET household_reference=?, enabled=? WHERE id=?',
            body.reference.trim(), body.enabled ? 1 : 0, body.id);
        if (!result.changes) fail(404, 'Invitation unavailable.');
        run('INSERT INTO audit(actor, action, subject) VALUES (?, ?, ?)', user.id, 'founding_invitation_updated', body.id);
      });
      return { ok: true };
    }

    // For a family the team has spoken to. The code on their printed card keeps working, so they can connect an account later.
    if (path === '/api/admin/founding/add') {
      const text = (name, max) => typeof body[name] === 'string' && body[name].trim().length <= max ? body[name].trim() : fail(400, 'Check the family’s details.');
      const id = Number(body.id);
      if (!Number.isInteger(id) || id < 1 || id > 100) fail(400, 'Choose the number on their card.');
      const [name, mobile, email, locality, address] = [text('name', 80), text('mobile', 20).replace(/[\s-]/g, '').replace(/^(\+91|0)(?=[6-9]\d{9}$)/, ''), text('email', 254).toLowerCase(), text('locality', 100), text('address', 300)];
      if (!name || !locality) fail(400, 'Enter the family’s name and their sector or locality.');
      if (!mobile && !email) fail(400, 'Enter a mobile number or an email, so you can reach them.');
      if (mobile && !/^[6-9][0-9]{9}$/.test(mobile)) fail(400, 'Enter a 10-digit Indian mobile number.');
      if (email && !validEmail(email)) fail(400, 'Enter a valid email.');
      if (body.agreed !== true) fail(400, 'Ask the family first, then tick the box.');
      const memberId = 'GS-' + String(id).padStart(3, '0');
      transaction(() => {
        const same = get(`SELECT f.member_id FROM founding_invitations f LEFT JOIN users u ON u.id=f.family_id WHERE ${taken} AND ((?<>'' AND f.mobile=?) OR (?<>'' AND (f.added_email=? OR u.email=?)))`, mobile, mobile, email, email, email);
        if (same) fail(409, `This mobile number or email already belongs to ${same.member_id}.`);
        const updated = run(`UPDATE founding_invitations SET added_name=?, added_email=?, mobile=?, locality=?, address=?, member_id=?, activation_status='enrolled',
          enrolled_at=CURRENT_TIMESTAMP, added_at=CURRENT_TIMESTAMP, added_by=? WHERE id=? AND enabled=1 AND NOT ${taken}`, name, email || null, mobile || null, locality, address || null, memberId, user.id, id);
        if (!updated.changes) fail(409, `${memberId} is already taken or disabled. Choose another number.`);
        run('INSERT INTO audit(actor, action, subject) VALUES (?, ?, ?)', user.id, 'founding_family_added', id);
      });
      return { ok: true, member_id: memberId };
    }

    if (path === '/api/admin/founding/reset-coupon') {
      if (!Number.isInteger(body.id) || body.id < 1 || body.id > 100) fail(400, 'Choose an invitation between 1 and 100.');
      let nextCoupon = '';
      transaction(() => {
        const current = get('SELECT id, invite_coupon FROM founding_invitations WHERE id=?', body.id);
        if (!current) fail(404, 'Invitation unavailable.');
        nextCoupon = makeCoupon(body.id, current.invite_coupon || '');
        run(
          `UPDATE founding_invitations
           SET invite_coupon=?, coupon_used_at=NULL, coupon_reset_at=CURRENT_TIMESTAMP,
               coupon=CASE WHEN family_id IS NULL THEN NULL ELSE coupon END
           WHERE id=?`,
          nextCoupon,
          body.id
        );
        run('INSERT INTO audit(actor, action, subject) VALUES (?, ?, ?)', user.id, 'founding_coupon_reset', body.id);
      });
      return { ok: true, id: body.id, invite_coupon: nextCoupon };
    }

    if (path === '/api/admin/founding/release') {
      if (!Number.isInteger(body.id) || body.id < 1 || body.id > 100) fail(400, 'Choose an invitation between 1 and 100.');
      let nextCoupon = '';
      transaction(() => {
        const current = get('SELECT id, invite_coupon, family_id, added_name FROM founding_invitations WHERE id=?', body.id);
        if (!current) fail(404, 'Invitation unavailable.');
        // Nobody has used the code of a family that was only added by hand, so the printed card stays good.
        nextCoupon = current.added_name && !current.family_id ? current.invite_coupon : makeCoupon(body.id, current.invite_coupon || '');
        run(
          `UPDATE founding_invitations
           SET added_name=NULL, added_email=NULL, address=NULL, added_by=NULL, added_at=NULL, family_id=NULL, mobile=NULL, locality=NULL, member_id=NULL,
               activation_status='not_started', coupon=NULL, invite_coupon=?,
               coupon_used_at=NULL, coupon_reset_at=CURRENT_TIMESTAMP, enrolled_at=NULL,
               hamper_status='not_scheduled'
           WHERE id=?`,
          nextCoupon,
          body.id
        );
        run('INSERT INTO audit(actor, action, subject) VALUES (?, ?, ?)', user.id, 'founding_slot_released', body.id);
      });
      return { ok: true, id: body.id, invite_coupon: nextCoupon };
    }

    if (path === '/api/admin/founding/summary') {
      const counts = get(`SELECT
        count(*) AS total,
        sum(case when ${taken} then 1 else 0 end) AS enrolled,
        sum(case when first_scan_at IS NOT NULL then 1 else 0 end) AS opened,
        sum(case when ${taken} then 0 else 1 end) AS unclaimed,
        sum(case when coupon_used_at IS NOT NULL then 1 else 0 end) AS coupons_used,
        sum(case when coupon_used_at IS NULL and enabled=1 and family_id IS NULL then 1 else 0 end) AS coupons_active
      FROM founding_invitations`);
      const recentEnrollments = all(`SELECT
        f.id, f.member_id, f.mobile, f.locality, f.invite_coupon, f.coupon,
        f.coupon_used_at, f.coupon_reset_at, f.enrolled_at, f.first_scan_at,
        f.scan_count, f.hamper_status, f.household_reference, f.added_name, f.address,
        coalesce(u.name, f.added_name) AS family_name, coalesce(${emailOf('u')}, f.added_email) AS family_email
      FROM founding_invitations f
      LEFT JOIN users u ON u.id = f.family_id
      WHERE ${taken}
      ORDER BY coalesce(f.enrolled_at, f.created_at) DESC, f.id DESC
      LIMIT 25`);
      return { counts, recentEnrollments };
    }

    if (['/api/admin/founding/list', '/api/admin/founding/export', '/api/admin/founding/preview'].includes(path)) {
      const preview = path.endsWith('/preview');
      if (preview && (!Number.isInteger(body.id) || body.id < 1 || body.id > 100)) fail(400, 'Choose an invitation between 1 and 100.');
      const rows = all(`SELECT f.*, coalesce(u.name, f.added_name) AS family_name, coalesce(${emailOf('u')}, f.added_email) AS family_email
        FROM founding_invitations f
        LEFT JOIN users u ON u.id = f.family_id
        WHERE (? IS NULL OR f.id=?) ORDER BY f.id`, preview ? body.id : null, preview ? body.id : null);
      const invitations = await Promise.all(rows.map(async ({ token, ...item }) => ({
        ...item,
        url: link(token),
        ...(preview || path.endsWith('/export')
          ? { qrSvg: await QRCode.toString(link(token), { type: 'svg', errorCorrectionLevel: 'Q', margin: 4, width: 300 }) }
          : {})
      })));
      return { invitations, ...benefits.published(), origin: origin.origin };
    }

    fail(404, 'Campaign action unavailable.');
  }
  return Object.assign(handle, { claim });
}
