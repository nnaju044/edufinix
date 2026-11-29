import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import {
  listAssigneesController,
  listStaffController,
  createStaffController,
  updateStaffController,
  setStaffActiveController,
  resetStaffPasswordController,
} from '../controllers/userController.js';

const router = Router();

// Assignees for lead assignment: Admin and Founder
router.get('/users/assignees', requireAuth, requireRoles('founder', 'admin'), listAssigneesController);

// Staff management endpoints: Admin only
router.get('/users/staff', requireAuth, requireRoles('admin'), listStaffController);
router.post('/users/staff', requireAuth, requireRoles('admin'), createStaffController);
router.patch('/users/staff/:id', requireAuth, requireRoles('admin'), updateStaffController);
router.patch('/users/staff/:id/active', requireAuth, requireRoles('admin'), setStaffActiveController);
router.post('/users/staff/:id/reset-password', requireAuth, requireRoles('admin'), resetStaffPasswordController);

export default router;
