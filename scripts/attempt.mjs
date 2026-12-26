// Payments need a number for each try (src/attempts.mjs). Checks that are about something else get a fresh one.
import { randomUUID } from 'node:crypto';
const paths = ['payments/tell', 'admin/payments/record', 'admin/payouts/record'];
export const withAttempt = (path, body) => paths.includes(path) && body && typeof body === 'object' && !('attempt' in body) ? { ...body, attempt:randomUUID() } : body;
