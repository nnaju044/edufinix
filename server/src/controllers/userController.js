import { User } from '../models/User.js';
import * as staffService from '../services/staffService.js';

export async function listAssigneesController(_req, res, next) {
  try {
    const items = await User.find({ role: 'salesperson', active: true }).select('name email phone').sort({ name: 1 }).lean();
    res.json({ items });
  } catch (error) { next(error); }
}

export async function listStaffController(req, res, next) {
  try {
    const items = await staffService.listStaff(req.query);
    res.json({ items });
  } catch (error) { next(error); }
}

export async function createStaffController(req, res, next) {
  try {
    const item = await staffService.createStaff(req.body || {});
    res.status(201).json({ staff: item });
  } catch (error) { next(error); }
}

export async function updateStaffController(req, res, next) {
  try {
    const item = await staffService.updateStaff(req.params.id, req.body || {});
    res.json({ staff: item });
  } catch (error) { next(error); }
}

export async function setStaffActiveController(req, res, next) {
  try {
    const { active } = req.body || {};
    if (typeof active !== 'boolean') {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Active must be a boolean' } });
    }
    const item = await staffService.setStaffActive(req.params.id, active, req.user.id || req.user._id);
    res.json({ staff: item });
  } catch (error) { next(error); }
}

export async function resetStaffPasswordController(req, res, next) {
  try {
    const { password, requirePasswordChange } = req.body || {};
    if (!password) {
      return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'New password is required' } });
    }
    const item = await staffService.resetStaffPassword(req.params.id, password, { requirePasswordChange });
    res.json({ staff: item });
  } catch (error) { next(error); }
}
