import { fail } from '../http.mjs';

export function dashboardRoutes({ get, all, founding }) {
  return {
    'GET /api/dashboard': async ({ user }) => {
      if (!user) fail(401, 'Sign in to view your dashboard.');
      const requirements = `SELECT r.*, u.name AS family_name FROM requirements r JOIN users u ON u.id=r.family_id`;
      const enquiries = `SELECT e.*,r.category,r.locality,r.schedule,r.budget,r.budget_unit,r.duration_minutes,u.name AS professional_name
        FROM enquiries e JOIN requirements r ON r.id=e.requirement_id JOIN users u ON u.id=e.professional_id`;
      if (user.role === 'family') return {
        requirements: all(requirements + ' WHERE r.family_id=? ORDER BY r.id DESC', user.id),
        enquiries: all(enquiries + ' WHERE r.family_id=? ORDER BY e.id DESC', user.id)
      };
      if (user.role === 'professional') return {
        profile: get('SELECT * FROM professionals WHERE user_id=?', user.id) || null,
        enquiries: all(enquiries + " WHERE e.professional_id=? AND e.status NOT IN ('cancelled') ORDER BY e.id DESC", user.id)
      };
      return {
        requirements: all(requirements.replace('u.name AS family_name','u.name AS family_name, u.email AS family_email') + ' ORDER BY r.id DESC'),
        professionals: all('SELECT p.*,u.name,u.email FROM professionals p JOIN users u ON u.id=p.user_id ORDER BY p.user_id DESC'),
        enquiries: all(enquiries + ' ORDER BY e.id DESC'),
        activity: all(`SELECT a.action,a.subject,a.created_at,u.name AS actor_name
          FROM audit a JOIN users u ON u.id=a.actor ORDER BY a.id DESC LIMIT 50`),
        founding: await founding('/api/admin/founding/summary', {}, user)
      };
    }
  };
}
