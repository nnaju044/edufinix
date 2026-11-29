import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, maxlength: 120 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
  phone: { type: String, trim: true, maxlength: 40, default: null },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['founder', 'admin', 'salesperson'], required: true },
  active: { type: Boolean, default: true, index: true },
  tokenVersion: { type: Number, default: 0 },
  requirePasswordChange: { type: Boolean, default: false },
  lastLoginAt: { type: Date, default: null },
}, { timestamps: true, toJSON: { transform: (_doc, ret) => { delete ret.passwordHash; delete ret.__v; return ret; } } });

userSchema.methods.setPassword = async function setPassword(password, { minLength = 12 } = {}) {
  const byteLen = typeof password === 'string' ? Buffer.byteLength(password, 'utf8') : 0;
  if (typeof password !== 'string' || byteLen < minLength || byteLen > 72) {
    throw new Error(`Password must be between ${minLength} and 72 UTF-8 bytes`);
  }
  this.passwordHash = await bcrypt.hash(password, 12);
};
userSchema.methods.verifyPassword = function verifyPassword(password) {
  return bcrypt.compare(password, this.passwordHash);
};

export const User = mongoose.model('User', userSchema);
