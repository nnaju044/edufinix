import { Router } from 'express';
import { createLandingLeadController } from '../controllers/landingIntegrationController.js';
import { requireLandingIntegrationAuth } from '../middleware/integrationAuth.js';
import { createRateLimit } from '../middleware/rateLimit.js';

const router = Router();
const integrationRateLimit = createRateLimit({
  windowMs: 60_000,
  max: 60,
  message: 'Too many integration requests. Try again shortly.',
});

router.post('/integrations/landing/leads', integrationRateLimit, requireLandingIntegrationAuth, createLandingLeadController);

export default router;
