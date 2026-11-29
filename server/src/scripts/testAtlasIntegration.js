import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { connectDatabase, verifyTransactionSupport } from '../config/database.js';
import { extractAndValidateTestDatabase } from '../config/testDbGuard.js';
import { User } from '../models/User.js';
import { Lead } from '../models/Lead.js';
import { LeadEvent } from '../models/LeadEvent.js';
import { ImportBatch } from '../models/ImportBatch.js';
import { ImportRow } from '../models/ImportRow.js';
import { FollowUp } from '../models/FollowUp.js';
import * as leadService from '../services/leadService.js';
import * as staffService from '../services/staffService.js';
import * as importService from '../services/importService.js';
import { getSalespersonWorkspace } from '../services/salespersonWorkspaceService.js';
import { inTransaction } from '../utils/transactions.js';

// Run identifier to tag all created records for deterministic, safe cleanup
const RUN_ID = `test_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
const results = [];
let targetDbName = null;
let connected = false;

function recordResult(name, passed, detail = '') {
  results.push({ name, passed, detail });
  const status = passed ? 'PASSED' : 'FAILED';
  console.log(`[${status}] ${name}${detail ? ` (${detail})` : ''}`);
}

async function run() {
  console.log(`=======================================================`);
  console.log(`EduFinix CRM — Isolated MongoDB Atlas Verification`);
  console.log(`Run ID: ${RUN_ID}`);
  console.log(`=======================================================`);

  // Phase 0: Validate Safety Guard & Read Environment
  let testMongoUri = null;
  try {
    const envText = await readFile(new URL('../../.env', import.meta.url), 'utf8');
    const env = dotenv.parse(envText);
    testMongoUri = env.TEST_MONGODB_URI?.trim();
  } catch (err) {
    console.error(`ERROR: Could not read server/.env: ${err.message}`);
    process.exit(1);
  }

  if (!testMongoUri) {
    console.error(`\nSTOPPED: TEST_MONGODB_URI is not configured in server/.env.`);
    console.error(`Safety Guard Requirement:`);
    console.error(`- Live Atlas integration tests require a dedicated TEST_MONGODB_URI.`);
    console.error(`- The URI must target the isolated database "edufinix_crm_test".`);
    console.error(`- Target cannot be the production database "edufinix_crm".`);
    process.exit(1);
  }

  // Safety Guard validation
  const guard = extractAndValidateTestDatabase(testMongoUri);
  if (!guard.valid) {
    console.error(`\nSTOPPED: Safety Guard Violation: ${guard.error}`);
    process.exit(1);
  }
  targetDbName = guard.databaseName;
  console.log(`Safety Guard: Verified target database is "${targetDbName}". Production database protected.\n`);

  // Connect to Atlas
  try {
    await connectDatabase(testMongoUri, { dbName: targetDbName });
    connected = true;
    if (mongoose.connection.db?.databaseName !== targetDbName) {
      throw new Error(`Connected database "${mongoose.connection.db?.databaseName}" does not match approved "${targetDbName}"`);
    }
    recordResult('MongoDB Connection to Atlas', true, `Target: ${targetDbName}`);
  } catch (err) {
    recordResult('MongoDB Connection to Atlas', false, err.message);
    process.exit(1);
  }

  // Track created IDs for guaranteed teardown
  const createdUserIds = [];
  const createdLeadIds = [];
  const createdBatchIds = [];

  try {
    // 1. Transaction & Topology Support
    try {
      await verifyTransactionSupport();
      recordResult('Atlas Replica-Set / Transaction Topology Support', true);
    } catch (err) {
      recordResult('Atlas Replica-Set / Transaction Topology Support', false, err.message);
      throw err;
    }

    // 2. Staff Account Creation and Authorization
    let adminUser, staffUser;
    try {
      adminUser = await staffService.createStaff({
        name: `Admin ${RUN_ID}`,
        email: `admin_${RUN_ID}@edufinix.test`,
        phone: '+91 99999 11111',
        password: 'secure-admin-pass-1234',
        role: 'admin',
        requirePasswordChange: false,
      });
      createdUserIds.push(adminUser.id);

      staffUser = await staffService.createStaff({
        name: `Staff ${RUN_ID}`,
        email: `staff_${RUN_ID}@edufinix.test`,
        phone: '+91 99999 22222',
        password: 'secure-staff-pass-1234',
        role: 'salesperson',
        requirePasswordChange: true,
      });
      createdUserIds.push(staffUser.id);

      assertUserHasNoPasswordHash(adminUser);
      assertUserHasNoPasswordHash(staffUser);
      recordResult('Staff Account Creation & Auth Boundary', true, 'Created Admin & Staff accounts');
    } catch (err) {
      recordResult('Staff Account Creation & Auth Boundary', false, err.message);
      throw err;
    }

    // 3. Lead Creation and Update
    let leadA;
    try {
      leadA = await leadService.createLead(adminUser, {
        name: `Student Lead ${RUN_ID}`,
        phone: '+91 98765 12345',
        source: 'Live Atlas Test',
        assignedTo: staffUser.id,
      });
      createdLeadIds.push(leadA._id);

      // Verify status change with mandatory remark
      const updated = await leadService.changeLeadStatus(staffUser, leadA.leadId, 'CONTACTED', 'Initial discussion conducted');
      if (updated.lead.status !== 'CONTACTED') throw new Error('Status was not updated');

      recordResult('Lead Creation, Assignment & Status Update', true, `Lead ID: ${leadA.leadId}`);
    } catch (err) {
      recordResult('Lead Creation, Assignment & Status Update', false, err.message);
      throw err;
    }

    // 4. Salesperson Workspace Retrieval & Aggregation (Regression Verification)
    try {
      const workspace = await getSalespersonWorkspace(staffUser);
      if (typeof workspace?.overview?.assignedLeads !== 'number') {
        throw new Error('Workspace response missing overview.assignedLeads');
      }
      if (workspace.overview.assignedLeads !== 1) {
        throw new Error(`Expected 1 assigned lead in workspace, found ${workspace.overview.assignedLeads}`);
      }
      if (!Array.isArray(workspace.followUps?.overdue)) {
        throw new Error('Workspace followUps.overdue is not an array');
      }

      // Also verify empty salesperson workspace
      const freshStaff = { _id: new mongoose.Types.ObjectId(), role: 'salesperson' };
      const emptyWs = await getSalespersonWorkspace(freshStaff);
      if (emptyWs.overview.assignedLeads !== 0) {
        throw new Error('Fresh salesperson did not receive 0 assigned leads');
      }

      recordResult('Salesperson Workspace Aggregation & Scoping', true, 'Aggregated pipeline successfully without $facet nesting error');
    } catch (err) {
      recordResult('Salesperson Workspace Aggregation & Scoping', false, err.message);
      throw err;
    }

    // 5. Duplicate Handling
    try {
      let duplicateCaught = false;
      try {
        await leadService.createLead(adminUser, {
          name: `Duplicate Phone Lead ${RUN_ID}`,
          phone: '+91 98765 12345', // Same phone as leadA
          source: 'Website',
        });
      } catch (err) {
        if (err.code === 'DUPLICATE_LEAD') duplicateCaught = true;
      }
      if (!duplicateCaught) throw new Error('Duplicate phone was not detected');
      recordResult('Duplicate Phone Detection', true, 'Duplicate lead rejected with 409 DUPLICATE_LEAD');
    } catch (err) {
      recordResult('Duplicate Phone Detection', false, err.message);
    }

    // 5. Lead Import Staging and Commit
    try {
      const p1 = `+91 91${Math.floor(10000000 + Math.random() * 90000000)}`;
      const p2 = `+91 92${Math.floor(10000000 + Math.random() * 90000000)}`;
      const csvBuffer = Buffer.from(
        `Full Name,Contact Number,Lead Source\nImport Student 1,${p1},Import CSV ${RUN_ID}\nImport Student 2,${p2},Import CSV ${RUN_ID}`
      );
      const fileMock = {
        originalname: `import_${RUN_ID}.csv`,
        buffer: csvBuffer,
        size: csvBuffer.length,
        mimetype: 'text/csv',
      };
      const staged = await importService.stageImport(adminUser, fileMock, {
        mapping: { name: 'Full Name', phone: 'Contact Number', source: 'Lead Source' },
        assignmentStrategy: { type: 'unassigned' },
      });
      const batchId = staged.batch._id || staged.batch.id;
      createdBatchIds.push(batchId);

      await importService.commitImport(adminUser, batchId);
      // Wait for async processBatch to complete
      let batchDoc = null;
      for (let i = 0; i < 30; i++) {
        await new Promise((r) => setTimeout(r, 500));
        batchDoc = await ImportBatch.findById(batchId);
        if (batchDoc && ['COMPLETED', 'COMPLETED_WITH_ERRORS'].includes(batchDoc.status)) {
          break;
        }
      }
      if (!batchDoc || batchDoc.status !== 'COMPLETED' || batchDoc.importedRows !== 2) {
        throw new Error(`Import commit did not complete as expected: status=${batchDoc?.status}, importedRows=${batchDoc?.importedRows}`);
      }
      // Track created leads from import for cleanup
      const importedLeads = await Lead.find({ source: `Import CSV ${RUN_ID}` }).select('_id');
      for (const l of importedLeads) createdLeadIds.push(l._id);

      recordResult('Lead Import Staging & Commit Flow', true, `Staged and committed batch ${batchId}`);
    } catch (err) {
      recordResult('Lead Import Staging & Commit Flow', false, err.message);
    }

    // 6. Transaction Rollback after Simulated Failure
    const probePhone = '+91 90000 99999';
    try {
      let rollbackVerified = false;
      try {
        await inTransaction(async (session) => {
          await Lead.create([{
            leadId: `EFX-PROBE-${RUN_ID}`,
            name: 'Transient Rollback Lead',
            phone: probePhone,
            normalizedPhone: '+919000099999',
            source: 'Rollback Probe',
            createdBy: adminUser.id,
            status: 'NEW',
          }], { session, ordered: true });

          // Verify it's visible inside the transaction
          const insideCount = await Lead.countDocuments({ phone: probePhone }).session(session);
          if (insideCount !== 1) throw new Error('Probe lead was not visible inside transaction');

          // Simulate unhandled failure inside transaction
          throw new Error('SIMULATED_TRANSACTION_FAILURE');
        });
      } catch (err) {
        if (err.message === 'SIMULATED_TRANSACTION_FAILURE') {
          // Verify it was rolled back outside the transaction
          const outsideCount = await Lead.countDocuments({ phone: probePhone });
          rollbackVerified = outsideCount === 0;
        } else {
          throw err;
        }
      }
      if (!rollbackVerified) throw new Error('Transient lead was still visible after transaction rollback');
      recordResult('Transaction Rollback on Simulated Failure', true, 'Transient records removed on rollback');
    } catch (err) {
      recordResult('Transaction Rollback on Simulated Failure', false, err.message);
    }

    // 7. Safe Retry Without Duplicate Lead Creation
    try {
      let retryLead;
      // Retry creating the lead successfully after previous failure
      retryLead = await leadService.createLead(adminUser, {
        name: 'Retry Lead Success',
        phone: probePhone,
        source: 'Retry Flow',
      });
      createdLeadIds.push(retryLead._id);

      const count = await Lead.countDocuments({ phone: probePhone });
      if (count !== 1) throw new Error(`Expected exactly 1 lead with phone ${probePhone}, found ${count}`);

      recordResult('Safe Retry Without Duplicate Creation', true, `Retry succeeded with leadId: ${retryLead.leadId}`);
    } catch (err) {
      recordResult('Safe Retry Without Duplicate Creation', false, err.message);
    }

  } finally {
    // 8. Cleanup of ONLY the Isolated Test Data
    console.log(`\n--- Cleaning Up Isolated Test Data (${RUN_ID}) ---`);
    if (connected && mongoose.connection.db?.databaseName === targetDbName) {
      try {
        if (createdLeadIds.length) {
          await Lead.deleteMany({ _id: { $in: createdLeadIds } });
          // LeadEvent documents have an immutability hook on deleteMany; remove directly via collection
          await mongoose.connection.db.collection('leadevents').deleteMany({ leadId: { $in: createdLeadIds } });
          await FollowUp.deleteMany({ leadId: { $in: createdLeadIds } });
        }
        if (createdUserIds.length) {
          await User.deleteMany({ _id: { $in: createdUserIds } });
          await mongoose.connection.db.collection('leadevents').deleteMany({ actorId: { $in: createdUserIds.map(id => new mongoose.Types.ObjectId(id)) } });
        }
        if (createdBatchIds.length) {
          await ImportBatch.deleteMany({ _id: { $in: createdBatchIds } });
          await ImportRow.deleteMany({ batchId: { $in: createdBatchIds } });
        }
        recordResult('Cleanup of Isolated Test Data', true, `Removed records created for run ${RUN_ID}`);
      } catch (err) {
        recordResult('Cleanup of Isolated Test Data', false, err.message);
      }
      await mongoose.disconnect().catch(() => { });
    }
  }

  console.log(`\n=======================================================`);
  console.log(`Verification Summary: ${results.filter(r => r.passed).length}/${results.length} Passed`);
  console.log(`=======================================================`);
}

function assertUserHasNoPasswordHash(u) {
  if (JSON.stringify(u).includes('passwordHash')) {
    throw new Error('User object leaked passwordHash');
  }
}

run().catch((err) => {
  console.error('Fatal execution error:', err.message);
  process.exit(1);
});
