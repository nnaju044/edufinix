import express from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import {
  exportSalesReportController,
  getSalesReportMetadataController,
} from '../controllers/salesReportController.js';

const router = express.Router();

router.get('/reports/sales/metadata', requireAuth, requireRoles('admin'), getSalesReportMetadataController);
router.post('/reports/sales/export', requireAuth, requireRoles('admin'), exportSalesReportController);

export default router;
