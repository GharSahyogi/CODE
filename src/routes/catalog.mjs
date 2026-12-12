import { services } from '../../public/services.js';
import { categories } from '../validation.mjs';

export function catalogRoutes() {
  return {
    'GET /api/catalog': () => ({services}),
    'GET /api/session': ({ user }) => ({ user: user || null, categories })
  };
}
