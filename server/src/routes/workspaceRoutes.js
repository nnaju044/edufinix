import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { salespersonWorkspaceController } from '../controllers/salespersonWorkspaceController.js';

const router = Router();
router.get('/workspace/salesperson', requireAuth, requireRoles('salesperson'), salespersonWorkspaceController);
export default router;
