import { getAnalyticsDashboard } from '../services/analyticsService.js';

export async function analyticsDashboardController(req, res, next) {
  try { res.json(await getAnalyticsDashboard(req.query)); }
  catch (error) { next(error); }
}
