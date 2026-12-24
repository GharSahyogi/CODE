import { services, rateUnits } from '../public/services.js';
import { fail } from './http.mjs';

export const categories = services.map(service => service.name);

export function field(body, name, max, optional = false) {
  const raw = body[name];
  const value = typeof raw === 'string' ? raw.trim() : '';
  if ((!optional && !value) || value.length > max) fail(400, 'Check the ' + name + ' field.');
  return value;
}
export function integer(body, name, max) {
  if (body[name] === '' || body[name] == null) fail(400, 'Enter a number for ' + name + '.');
  const value = Number(body[name]);
  if (!Number.isSafeInteger(value) || value < 0 || value > max) fail(400, 'Check the ' + name + ' field.');
  return value;
}
// The number of a saved record: a whole number from 1, never blank or zero.
export function recordId(body, name = 'id') {
  const value = body[name];
  if (!['string', 'number'].includes(typeof value) || !/^[1-9]\d{0,14}$/.test(String(value))) fail(400, 'Choose a valid record.');
  return Number(value);
}
export function rateUnit(body, key) {
  if (!(key in body)) return null;
  if (!rateUnits.includes(body[key])) fail(400, 'Choose a valid rate period.');
  return body[key];
}
export function visitDuration({duration_minutes: value}) {
  if (value === undefined || value === '') return null;
  if (!['number','string'].includes(typeof value) || !/^\d{1,4}$/.test(String(value)) ||
      Number(value) < 1 || Number(value) > 1440) fail(400, 'Enter a visit length between 1 and 1440 minutes.');
  return Number(value);
}
export function category(body) {
  if (!categories.includes(body.category)) fail(400, 'Choose a service category.');
  return body.category;
}
export function validEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); }
