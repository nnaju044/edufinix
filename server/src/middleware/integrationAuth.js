import crypto from 'node:crypto';
import { config } from '../config/env.js';

export function requireLandingIntegrationAuth(req, res, next) {
  const expected = config.landingIntegrationSecret || process.env.LANDING_INTEGRATION_SECRET?.trim();
  const provided = req.get('x-edufinix-integration-secret');
  if (!expected || typeof provided !== 'string' || !provided) {
    return res.status(401).json({
      success: false,
      code: 'INTEGRATION_UNAUTHORIZED',
      message: 'Invalid or missing integration credentials',
    });
  }

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');
  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return res.status(401).json({
      success: false,
      code: 'INTEGRATION_UNAUTHORIZED',
      message: 'Invalid or missing integration credentials',
    });
  }

  return next();
}
