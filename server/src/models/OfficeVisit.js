import mongoose from 'mongoose';

export const VISIT_STATUSES = ['PLANNED', 'CONFIRMED', 'COMPLETED', 'NO_SHOW', 'RESCHEDULED', 'CANCELLED'];

const officeVisitSchema = new mongoose.Schema({
  leadId: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true, index: true },
  assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  visitDate: { type: Date, required: true },
  status: { type: String, enum: VISIT_STATUSES, default: 'PLANNED', required: true },
  remarks: { type: String, trim: true, maxlength: 2000, default: '' },
  outcome: { type: String, trim: true, maxlength: 2000, default: null },
  completedAt: { type: Date, default: null },
}, { timestamps: true });

officeVisitSchema.index({ assignedTo: 1, status: 1, visitDate: 1 });
officeVisitSchema.index({ leadId: 1, visitDate: -1 });

export const OfficeVisit = mongoose.model('OfficeVisit', officeVisitSchema);
