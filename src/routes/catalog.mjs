import { services } from '../../public/services.js';
import { policyKinds } from '../../public/policy-text.js';
import { accepted, publishedPolicies } from '../business/policies.mjs';
import { publishedPlans } from '../business/plans.mjs';
import { prefersHindi } from '../http.mjs';
import { renewSession } from '../auth.mjs';
import { waysToSignIn } from './sign-in.mjs';
import { categories } from '../validation.mjs';

export function catalogRoutes(deps) {
  const { all } = deps;
  return {
    'GET /api/catalog': ({ req }) => ({services, plans: publishedPlans(all, prefersHindi(req))}),
    'GET /api/session': ctx => {
      const { user } = ctx;
      renewSession(deps, ctx);
      return { user: user || null, categories, signIn: waysToSignIn(),
      // What a new account is asked to accept. Empty until the founder publishes terms.
      policies: publishedPolicies(all).filter(item => accepted.includes(item.kind))
        .map(({ id, kind }) => ({ id, title: policyKinds[kind].title, path: policyKinds[kind].path })) };
    }
  };
}
