import express from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import {
  exportSalesReportController,
  getSalesReportMetadataController,
} from '../controllers/salesReportController.js';

const router = express.Router();

router.use(requireAuth);
router.use(requireRoles('admin'));

router.get('/reports/sales/metadata', getSalesReportMetadataController);
router.post('/reports/sales/export', exportSalesReportController);

export default router;
