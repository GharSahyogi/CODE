import {supportRoutes} from './support.mjs';
import {replacementRoutes} from './replacements.mjs';
import { timeOffRoutes } from './time-off.mjs';
import { checkRoutes } from './checks.mjs';
import { visitRoutes } from './routes/visits.mjs';
import { fail, jsonBody, limitInvitations, rawBody } from './http.mjs';
import { authenticate } from './auth.mjs';
import { catalogRoutes } from './routes/catalog.mjs';
import { accountRoutes } from './routes/account.mjs';
import { authRoutes } from './routes/auth.mjs';
import { dashboardRoutes } from './routes/dashboard.mjs';
import { directoryRoutes, listedPerson } from './routes/directory.mjs';
import { requirementRoutes } from './routes/requirements.mjs';
import { professionalRoutes } from './routes/professionals.mjs';
import { introductionRoutes } from './routes/introductions.mjs';
import { signInRoutes } from './routes/sign-in.mjs';
import { recoveryRoutes } from './routes/recovery.mjs';
import { notificationRoutes } from './routes/notifications.mjs';
import { operationsRoutes } from './routes/operations.mjs';
import { signInCodes, teamRoutes } from './business/team.mjs';
import { settingsRoutes, settingsStore } from './business/settings.mjs';
import { policyRoutes } from './business/policies.mjs';
import { openAreaRoutes } from './business/open-areas.mjs';
import { planRoutes } from './business/plans.mjs';
import { openingRoutes } from './openings.mjs';
import { pushRoutes } from './push.mjs';
import { placeRoutes } from './places.mjs';
import { areaRoutes } from './find-area.mjs';
import { routineRoutes } from './routines.mjs';
import { reliefRoutes } from './relief.mjs';
import { peopleRoutes } from './business/people.mjs';
import { attendanceRoutes } from './business/attendance.mjs';
import { checklistRoutes } from './business/checklist.mjs';
import { peopleDataRoutes } from './business/people-data.mjs';
import { reportRoutes } from './business/reports.mjs';
import { bookRoutes } from './business/books.mjs';
import { copyRoutes } from './business/copies.mjs';
import { coverRoutes } from './business/cover.mjs';
import { contactRoutes } from './business/contact.mjs';
import { surveyRoutes } from './business/survey.mjs';
import { feedbackRoutes } from './business/feedback.mjs';
import { safetyRoutes } from './business/safety.mjs';
import { recordId } from './validation.mjs';
import { agreementRoutes } from './business/agreements.mjs';
import { onlinePaymentRoutes, paymentProvider, paymentWebhook } from './business/online-payments.mjs';

// Each route module returns { 'METHOD /api/path': handler }. A handler receives
// { req, res, body, user, session, mobileAuth }. A POST handler that returns
// nothing responds with { ok: true }.
export const routeModules = [catalogRoutes, accountRoutes, authRoutes, dashboardRoutes, directoryRoutes,
  requirementRoutes, professionalRoutes, introductionRoutes, recoveryRoutes, notificationRoutes, operationsRoutes, visitRoutes, timeOffRoutes, replacementRoutes, supportRoutes, checkRoutes, teamRoutes,
  settingsRoutes, policyRoutes, openAreaRoutes, planRoutes, agreementRoutes, onlinePaymentRoutes, openingRoutes,
  safetyRoutes, attendanceRoutes, reportRoutes, peopleDataRoutes, checklistRoutes, pushRoutes, placeRoutes, peopleRoutes, routineRoutes, reliefRoutes, bookRoutes, feedbackRoutes, contactRoutes, coverRoutes, copyRoutes, signInRoutes, areaRoutes, surveyRoutes];

export function createApi(given) {
  const deps = { ...given, codes: signInCodes(given), settings: settingsStore(given), payments: given.payments === undefined ? paymentProvider() : given.payments };
  deps.listedPerson = body => listedPerson(given.db, given.all, recordId(body));
  const webhook = paymentWebhook(deps);
  const routes = new Map();
  for (const module of routeModules) {
    for (const [key, handler] of Object.entries(module(deps))) {
      if (routes.has(key)) throw new Error('Duplicate route ' + key);
      routes.set(key, handler);
    }
  }
  const { founding } = deps;

  return async function api(req, res, path) {
    const mobileAuth = ['/api/v1/mobile/login','/api/v1/mobile/register'].includes(path);
    // /api/v1/* is the versioned alias of the legacy /api/* routes.
    path = path.replace(/^\/api\/v1\/mobile\/(login|register)$/, '/api/$1').replace(/^\/api\/v1\//, '/api/');
    const { user, session } = authenticate(req, deps);
    const ctx = { req, res, user, session, mobileAuth };
    if (req.method === 'GET' && routes.has('GET ' + path)) return routes.get('GET ' + path)(ctx);
    if (req.method !== 'POST') fail(404, 'Page unavailable.');
    if (path === '/api/payments/webhook') return webhook(await rawBody(req), req.headers);
    // Reads its own body, after checking who is asking: a file is far larger than any form.
    if (path === '/api/admin/copies/return') return routes.get('POST ' + path)(ctx);
    // A policy is the only long text on the site, and a Hindi letter takes three bytes.
    ctx.body = await jsonBody(req, path === '/api/admin/policies/save' && user?.role === 'admin' ? 65536 : undefined);
    if (path === '/api/founding/claim') limitInvitations(req);
    // The Founding 100 campaign dispatches its own routes (see founding.mjs).
    if (path !== '/api/founding/register' && (path.startsWith('/api/founding/') || path.startsWith('/api/admin/founding/'))) {
      return founding(path, ctx.body, user);
    }
    const handler = routes.get('POST ' + path);
    if (!handler) fail(404, 'Action unavailable.');
    return (await handler(ctx)) ?? { ok: true };
  };
}
