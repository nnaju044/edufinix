import crypto from 'node:crypto';
import { readFile } from 'node:fs/promises';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { connectDatabase, verifyTransactionSupport } from '../config/database.js';
import { extractAndValidateTestDatabase } from '../config/testDbGuard.js';

const collectionName = `efx_verify_probe_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
const commitProbeId = `commit_${crypto.randomUUID()}`;
const rollbackProbeId = `rollback_${crypto.randomUUID()}`;
let connected = false;
let targetConfirmed = false;
let collectionCreated = false;
let collectionRemoved = false;
let commitVerified = false;
let transactionVerified = false;
let topologyVerified = false;
let phase = 'read server/.env';
let failureCategory = 'unknown';
let failurePhase = null;
let serverFailureCodes = [];
let targetDbName = null;

try {
  const envText = await readFile(new URL('../../.env', import.meta.url), 'utf8');
  const fileConfig = dotenv.parse(envText);

  // Require TEST_MONGODB_URI for live Atlas verification. Never fallback to customer database.
  const testMongoUri = fileConfig.TEST_MONGODB_URI?.trim();
  if (!testMongoUri) {
    throw new Error('TEST_MONGODB_URI is not set in server/.env. Refusing to run live integration tests without an explicit isolated test database URI.');
  }

  // Hard safety check: ensure the URI points strictly to an approved isolated test database
  const validation = extractAndValidateTestDatabase(testMongoUri);
  if (!validation.valid) {
    throw new Error(`Safety Guard Violation: ${validation.error}`);
  }
  targetDbName = validation.databaseName;

  phase = 'connect to Atlas test database';
  // Connect explicitly to the validated isolated test database
  await connectDatabase(testMongoUri, { dbName: targetDbName });
  connected = true;
  targetConfirmed = mongoose.connection.db?.databaseName === targetDbName;
  if (!targetConfirmed) throw new Error('Connected database did not match the approved test database');

  phase = 'verify replica-set transaction topology';
  await verifyTransactionSupport();
  topologyVerified = true;

  phase = 'create isolated probe collection';
  const collection = mongoose.connection.db.collection(collectionName);
  await mongoose.connection.db.createCollection(collectionName);
  collectionCreated = true;
  const session = await mongoose.startSession();
  try {
    let visibleInsideTransaction = 0;
    await session.withTransaction(async () => {
      await collection.insertOne({ _id: commitProbeId, purpose: 'commit-verification' }, { session });
    });
    commitVerified = (await collection.countDocuments({ _id: commitProbeId })) === 1;
    try {
      phase = 'insert and roll back transaction probe';
      await session.withTransaction(async () => {
        await collection.insertOne({ _id: rollbackProbeId, purpose: 'rollback-verification' }, { session });
        visibleInsideTransaction = await collection.countDocuments({ _id: rollbackProbeId }, { session });
        throw new Error('Intentional transaction rollback');
      });
    } catch (error) {
      if (error.message !== 'Intentional transaction rollback') throw error;
    }
    const visibleAfterRollback = await collection.countDocuments({ _id: rollbackProbeId });
    transactionVerified = visibleInsideTransaction === 1 && visibleAfterRollback === 0;
    if (!transactionVerified) throw new Error('Rollback verification did not pass');
  } finally {
    await session.endSession();
  }
} catch (error) {
  // Driver errors can contain connection metadata; keep console output credential-safe.
  failurePhase = phase;
  failureCategory = [error?.name, typeof error?.code === 'number' ? `code-${error.code}` : null, typeof error?.codeName === 'string' ? error.codeName : null, typeof error?.code === 'string' ? error.code : null].filter(Boolean).join(':') || 'configuration-or-database-error';
  const servers = error?.reason?.servers;
  if (servers && typeof servers.values === 'function') {
    for (const server of servers.values()) {
      let cause = server.error;
      for (let depth = 0; cause && depth < 4; depth += 1, cause = cause.cause) {
        const value = cause.code || cause.name;
        if (typeof value === 'string') serverFailureCodes.push(value);
      }
    }
    serverFailureCodes = serverFailureCodes.slice(0, 10);
  }
} finally {
  // Clean up ONLY the exact collection created by this test run in the confirmed test database
  if (connected && targetConfirmed && collectionCreated && mongoose.connection.db?.databaseName === targetDbName) {
    phase = 'remove isolated probe collection';
    try {
      await mongoose.connection.db.dropCollection(collectionName);
      collectionRemoved = true;
    } catch {
      collectionRemoved = false;
    }
  }
  if (connected) await mongoose.disconnect().catch(() => { });
}

if (connected && targetConfirmed && topologyVerified && collectionCreated && commitVerified && transactionVerified && collectionRemoved) {
  console.log('Environment loading: TEST_MONGODB_URI loaded from server/.env (value suppressed)');
  console.log('MongoDB Atlas connectivity: passed');
  console.log('Replica-set or sharded transaction support: passed');
  console.log(`Isolated target database: ${targetDbName}`);
  console.log(`Isolated probe collection: ${collectionName}`);
  console.log('Transaction commit: passed; committed test record was visible after commit');
  console.log('Transaction rollback: passed; transient test record was visible inside transaction and absent after rollback');
  console.log('Probe cleanup: passed; exact collection created by this run was dropped');
} else {
  const causeCodes = serverFailureCodes.length ? `; server causes: ${[...new Set(serverFailureCodes)].join(', ')}` : '';
  console.error(`Atlas verification failed during: ${failurePhase || phase}; target confirmed: ${targetConfirmed}; connected: ${connected}; transaction topology: ${topologyVerified}; collection created: ${collectionCreated}; commit: ${commitVerified}; rollback: ${transactionVerified}; cleanup: ${collectionCreated ? (collectionRemoved ? 'passed' : 'failed') : 'not-needed'}; category: ${failureCategory}${causeCodes}; connection details suppressed`);
  process.exitCode = 1;
}
