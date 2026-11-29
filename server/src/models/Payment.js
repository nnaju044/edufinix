import mongoose from 'mongoose';

export const PAYMENT_TYPES = ['ADVANCE', 'FULL'];

const paymentSchema = new mongoose.Schema({
  leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true, index: true },
  amount: { type: Number, required: true, min: 1 },
  paymentType: { type: String, enum: PAYMENT_TYPES, default: 'ADVANCE', required: true },
  paymentDate: { type: Date, required: true, default: Date.now },
  reference: { type: String, trim: true, maxlength: 120, default: null },
  remarks: { type: String, trim: true, maxlength: 2000, default: '' },
  recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  verified: { type: Boolean, default: false },
  verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  verifiedAt: { type: Date, default: null },
}, { timestamps: true });

paymentSchema.index({ leadId: 1, paymentDate: -1 });
paymentSchema.index({ recordedBy: 1, paymentDate: -1 });

export const Payment = mongoose.model('Payment', paymentSchema);
