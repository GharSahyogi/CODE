import { services } from '../../public/services.js';
import { policyKinds } from '../../public/policy-text.js';
import { accepted, publishedPolicies } from '../business/policies.mjs';
import { categories } from '../validation.mjs';

export function catalogRoutes({ all }) {
  return {
    'GET /api/catalog': () => ({services}),
    'GET /api/session': ({ user }) => ({ user: user || null, categories,
      // What a new account is asked to accept. Empty until the founder publishes terms.
      policies: publishedPolicies(all).filter(item => accepted.includes(item.kind))
        .map(({ id, kind }) => ({ id, title: policyKinds[kind].title, path: policyKinds[kind].path })) })
  };
}
