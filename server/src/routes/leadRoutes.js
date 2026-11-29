import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import {
  addLeadNoteController, assignLeadController, assignLeadsBatchController, changeLeadStatusController,
  completeFollowUpController, createLeadController, createLeadFollowUpController,
  getLeadController, listLeadEventsController, listLeadFollowUpsController,
  listLeadNotesController, listLeadsController, listOfficeVisitsController,
  listPaymentsController, logCallAttemptController, recordPaymentController,
  scheduleOfficeVisitController, unassignLeadsBatchController, updateLeadController, updateOfficeVisitController,
} from '../controllers/leadController.js';

const router = Router();
router.use(requireAuth);
router.get('/leads', listLeadsController);
router.post('/leads', requireRoles('admin'), createLeadController);
router.post('/leads/batch-assign', requireRoles('admin'), assignLeadsBatchController);
router.post('/leads/batch-unassign', requireRoles('admin'), unassignLeadsBatchController);
router.get('/leads/:id', getLeadController);
router.patch('/leads/:id', requireRoles('admin'), updateLeadController);
router.patch('/leads/:id/assign', requireRoles('admin'), assignLeadController);
router.patch('/leads/:id/status', requireRoles('admin', 'salesperson'), changeLeadStatusController);
router.post('/leads/:id/call-attempt', requireRoles('admin', 'salesperson'), logCallAttemptController);
router.get('/leads/:id/events', listLeadEventsController);
router.get('/leads/:id/notes', listLeadNotesController);
router.post('/leads/:id/notes', requireRoles('admin', 'salesperson'), addLeadNoteController);
router.get('/leads/:id/follow-ups', listLeadFollowUpsController);
router.post('/leads/:id/follow-ups', requireRoles('admin', 'salesperson'), createLeadFollowUpController);
router.patch('/follow-ups/:id/complete', requireRoles('admin', 'salesperson'), completeFollowUpController);

// Advance Payments
router.get('/leads/:id/payments', listPaymentsController);
router.post('/leads/:id/payments', requireRoles('admin', 'salesperson'), recordPaymentController);

// Office Visits
router.get('/leads/:id/office-visits', listOfficeVisitsController);
router.post('/leads/:id/office-visits', requireRoles('admin', 'salesperson'), scheduleOfficeVisitController);
router.patch('/office-visits/:id', requireRoles('admin', 'salesperson'), updateOfficeVisitController);

export default router;
