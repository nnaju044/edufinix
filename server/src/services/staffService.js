import mongoose from 'mongoose';
import { User } from '../models/User.js';
import { AuthSession } from '../models/AuthSession.js';
import { normalizePhone } from '../utils/phone.js';
import { httpError } from '../utils/httpError.js';

function validateName(name) {
  if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) {
    throw httpError(400, 'VALIDATION_ERROR', 'Name is required and must be at most 120 characters');
  }
  return name.trim();
}

function validateEmail(email) {
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || email.trim().length > 254) {
    throw httpError(400, 'VALIDATION_ERROR', 'A valid email address is required');
  }
  return email.trim().toLowerCase();
}

function validatePhone(phone) {
  if (!phone) return null;
  const trimmed = String(phone).trim();
  const normalized = normalizePhone(trimmed);
  if (!normalized) {
    throw httpError(400, 'INVALID_PHONE', 'Phone must include a country code and contain 8 to 15 digits');
  }
  return trimmed;
}

function validateTemporaryPassword(password) {
  if (typeof password !== 'string' || Buffer.byteLength(password, 'utf8') < 1 || Buffer.byteLength(password, 'utf8') > 72) {
    throw httpError(400, 'INVALID_PASSWORD', 'Temporary password must be between 1 and 72 UTF-8 bytes');
  }
}

export async function listStaff(query = {}) {
  const filter = { role: { $in: ['salesperson', 'admin'] } };
  if (query.role && ['salesperson', 'admin'].includes(query.role)) {
    filter.role = query.role;
  }
  if (query.active !== undefined) {
    if (query.active === 'true' || query.active === true) filter.active = true;
    else if (query.active === 'false' || query.active === false) filter.active = false;
  }
  if (query.q && typeof query.q === 'string' && query.q.trim()) {
    const q = query.q.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(q, 'i');
    filter.$or = [{ name: regex }, { email: regex }, { phone: regex }];
  }
  const users = await User.find(filter)
    .select('name email phone role active requirePasswordChange lastLoginAt createdAt updatedAt')
    .sort({ createdAt: -1 })
    .lean();
  return users.map((u) => ({
    id: String(u._id),
    name: u.name,
    email: u.email,
    phone: u.phone || null,
    role: u.role,
    active: u.active,
    requirePasswordChange: Boolean(u.requirePasswordChange),
    lastLoginAt: u.lastLoginAt || null,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  }));
}

export async function createStaff({ name, email, phone, password, role = 'salesperson', requirePasswordChange = true }) {
  const validName = validateName(name);
  const validEmail = validateEmail(email);
  const validPhone = validatePhone(phone);
  validateTemporaryPassword(password);
  if (!['salesperson', 'admin'].includes(role)) {
    throw httpError(400, 'INVALID_ROLE', 'Staff role must be either salesperson or admin');
  }
  const existing = await User.findOne({ email: validEmail });
  if (existing) {
    throw httpError(409, 'EMAIL_EXISTS', 'A user with this email address already exists');
  }
  const user = new User({
    name: validName,
    email: validEmail,
    phone: validPhone,
    role,
    active: true,
    requirePasswordChange: true, // Temporary password always forces password change upon login
    tokenVersion: 0,
  });
  await user.setPassword(password, { minLength: 1 });
  await user.save();
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone || null,
    role: user.role,
    active: user.active,
    requirePasswordChange: user.requirePasswordChange,
    lastLoginAt: user.lastLoginAt || null,
    createdAt: user.createdAt,
  };
}

export async function updateStaff(staffId, { name, email, phone, role }) {
  if (!mongoose.Types.ObjectId.isValid(staffId)) {
    throw httpError(400, 'INVALID_ID', 'Invalid staff ID');
  }
  const user = await User.findById(staffId);
  if (!user || user.role === 'founder') {
    throw httpError(404, 'STAFF_NOT_FOUND', 'Staff member was not found');
  }
  if (name !== undefined) user.name = validateName(name);
  if (email !== undefined) {
    const validEmail = validateEmail(email);
    if (validEmail !== user.email) {
      const existing = await User.findOne({ email: validEmail, _id: { $ne: user._id } });
      if (existing) throw httpError(409, 'EMAIL_EXISTS', 'Email is already taken by another user');
      user.email = validEmail;
    }
  }
  if (phone !== undefined) user.phone = validatePhone(phone);
  if (role !== undefined) {
    if (!['salesperson', 'admin'].includes(role)) {
      throw httpError(400, 'INVALID_ROLE', 'Staff role must be either salesperson or admin');
    }
    user.role = role;
  }
  await user.save();
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone || null,
    role: user.role,
    active: user.active,
    requirePasswordChange: Boolean(user.requirePasswordChange),
    lastLoginAt: user.lastLoginAt || null,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export async function setStaffActive(staffId, active, actorId) {
  if (!mongoose.Types.ObjectId.isValid(staffId)) {
    throw httpError(400, 'INVALID_ID', 'Invalid staff ID');
  }
  if (String(staffId) === String(actorId)) {
    throw httpError(400, 'CANNOT_DEACTIVATE_SELF', 'You cannot change your own account active status');
  }
  const user = await User.findById(staffId);
  if (!user || user.role === 'founder') {
    throw httpError(404, 'STAFF_NOT_FOUND', 'Staff member was not found');
  }
  user.active = Boolean(active);
  // Increment tokenVersion on deactivation to invalidate any currently active access tokens
  if (!user.active) {
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    // Revoke all refresh sessions
    await AuthSession.updateMany({ user: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
  }
  await user.save();
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone || null,
    role: user.role,
    active: user.active,
    requirePasswordChange: Boolean(user.requirePasswordChange),
    lastLoginAt: user.lastLoginAt || null,
  };
}

export async function resetStaffPassword(staffId, newPassword, { requirePasswordChange = true } = {}) {
  if (!mongoose.Types.ObjectId.isValid(staffId)) {
    throw httpError(400, 'INVALID_ID', 'Invalid staff ID');
  }
  validateTemporaryPassword(newPassword);
  const user = await User.findById(staffId).select('+passwordHash');
  if (!user || user.role === 'founder') {
    throw httpError(404, 'STAFF_NOT_FOUND', 'Staff member was not found');
  }
  await user.setPassword(newPassword, { minLength: 1 });
  user.requirePasswordChange = true;
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  // Revoke all existing sessions
  await AuthSession.updateMany({ user: user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    requirePasswordChange: user.requirePasswordChange,
  };
}
