import test from 'node:test';
import assert from 'node:assert/strict';
import { APPROVED_TEST_DATABASES, assertSafeTestMongoUri, extractAndValidateTestDatabase } from '../src/config/testDbGuard.js';

test('extractAndValidateTestDatabase approves valid test databases in standard and srv URIs', () => {
  const srvUri = 'mongodb+srv://test_user:secret@cluster0.isj03vm.mongodb.net/edufinix_crm_test?retryWrites=true&w=majority';
  const res1 = extractAndValidateTestDatabase(srvUri);
  assert.equal(res1.valid, true);
  assert.equal(res1.databaseName, 'edufinix_crm_test');

  const standardUri = 'mongodb://test_user:secret@127.0.0.1:27017/edufinix_crm_test';
  const res2 = extractAndValidateTestDatabase(standardUri);
  assert.equal(res2.valid, true);
  assert.equal(res2.databaseName, 'edufinix_crm_test');
});

test('extractAndValidateTestDatabase strictly rejects production database edufinix_crm', () => {
  const prodSrv = 'mongodb+srv://admin_user:secret@cluster0.isj03vm.mongodb.net/edufinix_crm?retryWrites=true&w=majority';
  const res = extractAndValidateTestDatabase(prodSrv);
  assert.equal(res.valid, false);
  assert.equal(res.databaseName, 'edufinix_crm');
  assert.match(res.error, /cannot target the production database "edufinix_crm"/);
});

test('extractAndValidateTestDatabase rejects arbitrary or non-allowlisted databases', () => {
  const unapprovedUri = 'mongodb+srv://user:secret@cluster0.isj03vm.mongodb.net/some_other_db?retryWrites=true';
  const res = extractAndValidateTestDatabase(unapprovedUri);
  assert.equal(res.valid, false);
  assert.equal(res.databaseName, 'some_other_db');
  assert.match(res.error, /is not in the approved test database allowlist/);
});

test('extractAndValidateTestDatabase rejects URIs without database paths', () => {
  const noDbUri = 'mongodb+srv://user:secret@cluster0.isj03vm.mongodb.net/?retryWrites=true';
  const res = extractAndValidateTestDatabase(noDbUri);
  assert.equal(res.valid, false);
  assert.match(res.error, /must explicitly specify a database name path/);
});

test('assertSafeTestMongoUri throws when TEST_MONGODB_URI is missing or unsafe', () => {
  assert.throws(() => assertSafeTestMongoUri({}), /TEST_MONGODB_URI is not set/);
  assert.throws(
    () => assertSafeTestMongoUri({ TEST_MONGODB_URI: 'mongodb+srv://u:p@c.net/edufinix_crm' }),
    /cannot target the production database/
  );
});
