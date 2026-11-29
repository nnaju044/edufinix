export const APPROVED_TEST_DATABASES = Object.freeze([
  'edufinix_crm_test',
]);

/**
 * Extracts and validates the database name from a MongoDB connection string.
 * Enforces that only explicitly allowlisted test databases can be targeted for integration testing.
 * Strictly forbids targeting the production/customer database ('edufinix_crm') or any unapproved database.
 *
 * @param {string} uri - The MongoDB URI to validate
 * @returns {{ valid: boolean, databaseName: string, error?: string }}
 */
export function extractAndValidateTestDatabase(uri) {
  if (!uri || typeof uri !== 'string') {
    return { valid: false, databaseName: '', error: 'TEST_MONGODB_URI must be a non-empty string' };
  }

  const trimmed = uri.trim();
  if (!trimmed) {
    return { valid: false, databaseName: '', error: 'TEST_MONGODB_URI cannot be empty' };
  }

  // Parse URI protocol, host, and pathname safely without logging or exposing credentials
  let pathname = '';
  try {
    // Normalizing protocol prefix to standard http scheme allows WHATWG URL parser to extract pathname reliably
    const normalized = trimmed.replace(/^mongodb(\+srv)?:\/\//i, 'http://');
    const parsed = new URL(normalized);
    pathname = parsed.pathname;
  } catch {
    return { valid: false, databaseName: '', error: 'TEST_MONGODB_URI could not be parsed as a valid URI' };
  }

  // Pathname is expected to be '/<dbName>' or '/<dbName>?options'
  const rawDb = pathname.replace(/^\//, '').split('?')[0].trim();
  if (!rawDb) {
    return {
      valid: false,
      databaseName: '',
      error: 'TEST_MONGODB_URI must explicitly specify a database name path (e.g. .../edufinix_crm_test)',
    };
  }

  // Hard safety guard: Explicitly reject production or default CRM database names
  if (rawDb.toLowerCase() === 'edufinix_crm') {
    return {
      valid: false,
      databaseName: rawDb,
      error: 'SAFETY GUARD REJECTION: TEST_MONGODB_URI cannot target the production database "edufinix_crm"',
    };
  }

  // Only allow explicitly approved test-only databases
  if (!APPROVED_TEST_DATABASES.includes(rawDb)) {
    return {
      valid: false,
      databaseName: rawDb,
      error: `SAFETY GUARD REJECTION: Database "${rawDb}" is not in the approved test database allowlist (${APPROVED_TEST_DATABASES.join(', ')})`,
    };
  }

  return { valid: true, databaseName: rawDb };
}

/**
 * Validates TEST_MONGODB_URI from environment and throws a descriptive error
 * if safety constraints or allowlists are violated.
 *
 * @param {Record<string, string | undefined>} env
 * @returns {string} The validated TEST_MONGODB_URI
 */
export function assertSafeTestMongoUri(env = process.env) {
  const uri = env.TEST_MONGODB_URI?.trim();
  if (!uri) {
    throw new Error('TEST_MONGODB_URI is not set in environment or server/.env');
  }

  const { valid, databaseName, error } = extractAndValidateTestDatabase(uri);
  if (!valid) {
    throw new Error(error || 'TEST_MONGODB_URI failed safety validation');
  }

  return uri;
}
