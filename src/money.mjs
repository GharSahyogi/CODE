// Money is stored as whole paise. Amounts arrive as rupees with up to two decimal places.
import { fail } from './http.mjs';

export function paise(body, name, max = 10_000_000) {
  const text = String(body[name] ?? '').trim().replace(/,/g, '');
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(text)) fail(400, 'Enter an amount in rupees, such as 4500 or 4500.50.');
  const [rupees, part = ''] = text.split('.');
  const value = Number(rupees) * 100 + Number(part.padEnd(2, '0'));
  if (value > max * 100) fail(400, 'That amount is too large.');
  return value;
}
