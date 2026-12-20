import { captureLandingLead } from '../services/landingIntegrationService.js';

export async function createLandingLeadController(req, res, next) {
  try {
    const result = await captureLandingLead(req.body || {});
    return res.status(result.status).json(result.body);
  } catch (error) {
    return next(error);
  }
}
