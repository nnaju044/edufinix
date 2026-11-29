import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { createRateLimit } from '../middleware/rateLimit.js';
import { commitImportController, getImportController, inspectImportController, listImportsController, rejectedRowsController, stageImportController } from '../controllers/importController.js';

const router = Router();
const uploadRateLimit = createRateLimit({ windowMs: 60_000, max: 10, message: 'Too many import uploads. Try again shortly.' });
router.get('/imports/leads', requireAuth, requireRoles('admin'), listImportsController);
router.post('/imports/leads/inspect', requireAuth, requireRoles('admin'), uploadRateLimit, inspectImportController);
router.post('/imports/leads', requireAuth, requireRoles('admin'), uploadRateLimit, stageImportController);
router.get('/imports/leads/:batchId/rejected.csv', requireAuth, requireRoles('admin'), rejectedRowsController);
router.get('/imports/leads/:batchId', requireAuth, requireRoles('admin'), getImportController);
router.post('/imports/leads/:batchId/commit', requireAuth, requireRoles('admin'), commitImportController);
export default router;
