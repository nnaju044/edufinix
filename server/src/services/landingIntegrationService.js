import { Lead } from '../models/Lead.js';
import { LeadEvent } from '../models/LeadEvent.js';
import { User } from '../models/User.js';
import { httpError } from '../utils/httpError.js';
import { createLeadId } from '../utils/leadIds.js';
import { normalizePhone } from '../utils/phone.js';
import { inTransaction } from '../utils/transactions.js';

function cleanString(value, label, max, { required = false } = {}) {
  if (value === undefined || value === null || String(value).trim() === '') {
    if (required) throw httpError(400, 'VALIDATION_ERROR', `${label} is required`);
    return null;
  }
  if (typeof value !== 'string') throw httpError(400, 'VALIDATION_ERROR', `${label} must be a string`);
  const trimmed = value.trim();
  if (trimmed.length > max) throw httpError(400, 'VALIDATION_ERROR', `${label} must be at most ${max} characters`);
  return trimmed;
}

function buildCustomFields(input) {
  const fields = {};
  if (typeof input.experience === 'string' && input.experience.trim()) {
    fields.experience = input.experience.trim().slice(0, 120);
  }
  if (Array.isArray(input.interests) && input.interests.length) {
    fields.interests = input.interests
      .map((item) => String(item || '').trim())
      .filter(Boolean)
      .join(', ')
      .slice(0, 500);
  }
  if (typeof input.trainingPreference === 'string' && input.trainingPreference.trim()) {
    fields.trainingPreference = input.trainingPreference.trim().slice(0, 120);
  }
  if (input.attribution && typeof input.attribution === 'object') {
    if (typeof input.attribution.source === 'string' && input.attribution.source.trim()) {
      fields.attributionSource = input.attribution.source.trim().slice(0, 120);
    }
    if (typeof input.attribution.campaignId === 'string' && input.attribution.campaignId.trim()) {
      fields.campaignId = input.attribution.campaignId.trim().slice(0, 120);
    }
  }
  if (input.consent && typeof input.consent === 'object') {
    if (typeof input.consent.accepted === 'boolean') {
      fields.consentAccepted = String(input.consent.accepted);
    }
    if (typeof input.consent.timestamp === 'string' && input.consent.timestamp.trim()) {
      fields.consentTimestamp = input.consent.timestamp.trim().slice(0, 64);
    }
    if (typeof input.consent.privacyPolicyVersion === 'string' && input.consent.privacyPolicyVersion.trim()) {
      fields.privacyPolicyVersion = input.consent.privacyPolicyVersion.trim().slice(0, 64);
    }
  }
  return fields;
}

async function findPhoneDuplicate(normalizedPhone) {
  if (!normalizedPhone) return null;
  const suffix = normalizedPhone.slice(-7);
  return Lead.findOne({
    isArchived: false,
    $or: [{ normalizedPhone }, { phoneSuffix: suffix }],
  }).select('leadId name phone normalizedPhone').lean();
}

export async function captureLandingLead(input = {}) {
  const externalLeadId = cleanString(input.leadId, 'leadId', 120, { required: true });
  const name = cleanString(input.name, 'name', 160, { required: true });
  const rawPhone = cleanString(input.phone, 'phone', 40, { required: false });
  const normalizedPhone = rawPhone ? normalizePhone(rawPhone) : null;
  if (rawPhone && !normalizedPhone) {
    throw httpError(400, 'INVALID_PHONE', 'Phone must include a country code and contain 8 to 15 digits');
  }

  // 1. Idempotency check: return existing CRM lead if externalLeadId was already captured
  const existingByExternalId = await Lead.findOne({ externalLeadId }).select('leadId externalLeadId status').lean();
  if (existingByExternalId) {
    return {
      status: 200,
      body: {
        success: true,
        data: {
          leadId: existingByExternalId.leadId,
          externalLeadId: existingByExternalId.externalLeadId,
          status: existingByExternalId.status,
        },
      },
    };
  }

  // 2. Duplicate phone check
  const duplicate = await findPhoneDuplicate(normalizedPhone);
  if (duplicate) {
    return {
      status: 409,
      body: {
        success: false,
        code: 'DUPLICATE_LEAD',
        message: 'A lead with this phone number already exists.',
        existingLeadId: duplicate.leadId,
      },
    };
  }

  const customFields = buildCustomFields(input);

  // 3. Create lead atomically, handling concurrent duplicate externalLeadId races safely
  try {
    const lead = await inTransaction(async (session) => {
      const systemActor = await User.findOne({ role: 'admin', active: true }).select('_id').session(session).lean();
      const doc = new Lead({
        leadId: createLeadId(),
        externalLeadId,
        name,
        phone: rawPhone,
        normalizedPhone,
        phoneSuffix: normalizedPhone ? normalizedPhone.slice(-7) : null,
        email: null,
        source: 'Website - EduFinix Landing',
        status: 'NEW',
        priority: 'MEDIUM',
        createdBy: systemActor?._id || null,
        customFields,
        isArchived: false,
      });
      await doc.save({ session });
      if (systemActor?._id) {
        await LeadEvent.create([{
          leadId: doc._id,
          actorId: systemActor._id,
          eventType: 'LEAD_CREATED',
          previousValue: null,
          newValue: { leadId: doc.leadId, externalLeadId, status: doc.status },
          description: `Lead ${doc.leadId} captured from EduFinix landing website (${externalLeadId})`,
        }], { session, ordered: true });
      }
      return doc;
    });

    return {
      status: 201,
      body: {
        success: true,
        data: {
          leadId: lead.leadId,
          externalLeadId: lead.externalLeadId,
          status: lead.status,
        },
      },
    };
  } catch (err) {
    if (err?.code === 11000) {
      const winner = await Lead.findOne({ externalLeadId }).select('leadId externalLeadId status').lean();
      if (winner) {
        return {
          status: 200,
          body: {
            success: true,
            data: {
              leadId: winner.leadId,
              externalLeadId: winner.externalLeadId,
              status: winner.status,
            },
          },
        };
      }
    }
    throw err;
  }
}
