// Policies move from draft to published. Published versions are never edited, so what each person accepted is known.
import { fillPolicy, policyGaps, policyKinds } from '../../public/policy-text.js';
import { requireRole } from '../auth.mjs';
import { fail } from '../http.mjs';
import { integer } from '../validation.mjs';
import { policyDrafts } from './policy-drafts.mjs';

const maxLength = 12_000;
// The policies people accept. The others are information.
export const accepted = ['terms', 'privacy'];

export const publishedPolicies = all => all(`SELECT p.id,p.kind,p.body,p.body_hi,p.published_at FROM policies p WHERE p.status='published'
  AND p.id=(SELECT max(q.id) FROM policies q WHERE q.kind=p.kind AND q.status='published')`);

export const policiesToAccept = (all, userId) => publishedPolicies(all).filter(item => accepted.includes(item.kind) &&
  !all('SELECT 1 FROM policy_acceptances WHERE user_id=? AND policy_id=?', userId, item.id).length)
  .map(({ id, kind }) => ({ id, kind, title:policyKinds[kind].title, path:policyKinds[kind].path }));

// Records only current versions, so a stale page cannot accept something the person did not see.
export function acceptPolicies({ all, run, audit }, userId, ids, time) {
  const wanted = new Set((Array.isArray(ids) ? ids : String(ids ?? '').split(',')).map(Number));
  for (const { id } of policiesToAccept(all, userId).filter(item => wanted.has(item.id))) {
    run('INSERT INTO policy_acceptances(user_id,policy_id,accepted_at) VALUES (?,?,?)', userId, id, time);
    audit(userId, 'policy_accepted', id);
  }
}

export function policyRoutes(deps) {
  const { get, all, run, transaction, audit, settings, now = Date.now } = deps;
  const kindOf = body => {
    if (!Object.hasOwn(policyKinds, body.kind)) fail(400, 'Choose a listed policy.');
    return body.kind;
  };
  const draftOf = kind => get("SELECT * FROM policies WHERE kind=? AND status='draft'", kind);
  return {
    'POST /api/admin/policies': ({ user }) => {
      requireRole(user, 'admin');
      const business = settings.read('business');
      return {
        policies: Object.keys(policyKinds).map(kind => {
          const draft = draftOf(kind);
          const body = draft?.body ?? policyDrafts[kind];
          const body_hi = draft?.body_hi ?? '';
          return { kind, body, body_hi, revision:draft?.revision ?? 0, saved:Boolean(draft), gaps:policyGaps(body, business), gaps_hi:policyGaps(body_hi, business),
            versions: all(`SELECT p.id,p.published_at,u.name AS published_by,(SELECT count(*) FROM policy_acceptances a WHERE a.policy_id=p.id) AS accepted
              FROM policies p JOIN users u ON u.id=p.published_by WHERE p.kind=? AND p.status='published' ORDER BY p.id DESC`, kind) };
        }),
        business
      };
    },

    'POST /api/admin/policies/save': ({ body, user }) => {
      requireRole(user, 'admin');
      const kind = kindOf(body);
      const text = typeof body.body === 'string' ? body.body.replace(/\r/g, '').trim() : '';
      // The Hindi is optional, and is saved beside the English it goes with.
      const hindi = body.language === 'hi';
      if (!(hindi && !text) && (text.length < 40 || text.length > maxLength)) fail(400, `Write between 40 and ${maxLength} characters.`);
      const revision = integer(body, 'revision', 1_000_000);
      transaction(() => {
        const draft = draftOf(kind);
        if ((draft?.revision ?? 0) !== revision) fail(409, 'Someone else changed this draft. Refresh before saving, and copy your text first.');
        if (hindi && !draft) fail(409, 'Save the English draft first.');
        if (hindi) run('UPDATE policies SET body_hi=?,revision=revision+1,updated_at=? WHERE id=?', text, now(), draft.id);
        else if (draft) run('UPDATE policies SET body=?,revision=revision+1,updated_at=? WHERE id=?', text, now(), draft.id);
        else run("INSERT INTO policies(kind,body,status,revision,created_by,updated_at) VALUES (?,?,'draft',1,?,?)", kind, text, user.id, now());
        audit(user.id, 'policy_draft_saved', user.id);
      });
    },

    // Fills in the business details and freezes the text.
    'POST /api/admin/policies/publish': ({ body, user }) => {
      requireRole(user, 'admin');
      const kind = kindOf(body);
      if (body.approved !== true) fail(400, 'Confirm that you have read this and approve it.');
      transaction(() => {
        const draft = draftOf(kind);
        if (!draft) fail(409, 'Save the draft first.');
        if (draft.revision !== integer(body, 'revision', 1_000_000)) fail(409, 'This draft changed. Read it again before publishing.');
        const business = settings.read('business');
        const gaps = [...new Set([...policyGaps(draft.body, business), ...policyGaps(draft.body_hi, business)])];
        if (gaps.length) fail(409, 'Finish these first: ' + gaps.join(', '));
        run("UPDATE policies SET status='published',body=?,body_hi=?,published_by=?,published_at=? WHERE id=?", fillPolicy(draft.body, business), fillPolicy(draft.body_hi, business), user.id, now(), draft.id);
        audit(user.id, 'policy_published', draft.id);
      });
    },

    'POST /api/policies/accept': ({ body, user }) => {
      if (!user) fail(401, 'Sign in to continue.');
      transaction(() => acceptPolicies(deps, user.id, body.ids, now()));
    }
  };
}
