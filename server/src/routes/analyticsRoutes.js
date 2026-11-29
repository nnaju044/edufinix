import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { analyticsDashboardController } from '../controllers/analyticsController.js';

const router = Router();
router.get('/analytics/overview', requireAuth, requireRoles('founder', 'admin'), analyticsDashboardController);
export default router;
