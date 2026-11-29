import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import mongoose from 'mongoose';

process.env.NODE_ENV = 'production';
process.env.PORT = '9000';
process.env.CLIENT_ORIGIN = 'http://localhost:5174';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/edufinix_test';
process.env.JWT_ACCESS_SECRET = 'a'.repeat(48);
process.env.JWT_REFRESH_SECRET = 'b'.repeat(48);

const [{ loadConfig }, { User }, { AuthSession }, { signAccessToken, verifyAccessToken }, { createApp }] = await Promise.all([
  import('../src/config/env.js'),
  import('../src/models/User.js'),
  import('../src/models/AuthSession.js'),
  import('../src/utils/tokens.js'),
  import('../src/app.js'),
]);
const staffService = await import('../src/services/staffService.js');
const authService = await import('../src/services/authService.js');

function mockResponse(app) {
  const response = {
    statusCode: 200,
    headers: {},
    cookies: {},
    writableEnded: false,
    headersSent: false,
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    getHeader(name) { return this.headers[name.toLowerCase()]; },
    removeHeader(name) { delete this.headers[name.toLowerCase()]; },
    status(code) { this.statusCode = code; return this; },
    cookie(name, value, options) { this.cookies[name] = { value, options }; return this; },
    clearCookie(name, options) { this.cookies[name] = { value: '', options }; return this; },
    end(body) { this.body = body?.toString() || ''; this.finished = true; this.writableEnded = true; this.headersSent = true; return this; },
  };
  Object.setPrototypeOf(response, app.response);
  return response;
}

async function invoke(app, { method = 'GET', path, body, headers = {} }) {
  const encoded = body === undefined ? null : Buffer.from(JSON.stringify(body));
  const req = Readable.from(encoded ? [encoded] : []);
  const socket = { remoteAddress: '127.0.0.1', encrypted: true };
  Object.assign(req, {
    url: path, originalUrl: path, method,
    headers: { host: 'localhost', ...(encoded ? { 'content-type': 'application/json', 'content-length': String(encoded.length) } : {}), ...headers },
    socket, connection: socket,
  });
  Object.setPrototypeOf(req, app.request);
  const res = mockResponse(app);
  await new Promise((resolve, reject) => {
    res.end = (data) => { res.body = data?.toString() || ''; res.finished = true; res.writableEnded = true; res.headersSent = true; resolve(); return res; };
    try { app(req, res); } catch (error) { reject(error); }
    setTimeout(() => { if (!res.finished) reject(new Error(`No response for ${method} ${path}`)); }, 300);
  });
  return { status: res.statusCode, headers: res.headers, cookies: res.cookies, body: res.body ? JSON.parse(res.body) : null };
}

test('Admin can create, edit, deactivate, reactivate, and reset staff accounts via service', async () => {
  const usersMap = new Map();
  const sessionsMap = new Map();

  const originalFindOne = User.findOne;
  const originalFindById = User.findById;
  const originalFind = User.find;
  const originalSessionUpdateMany = AuthSession.updateMany;

  User.findOne = (query) => {
    for (const u of usersMap.values()) {
      if (query.email && u.email === query.email) {
        return Promise.resolve(u);
      }
    }
    return Promise.resolve(null);
  };

  User.findById = (id) => {
    const user = usersMap.get(String(id)) || null;
    return {
      select: () => Promise.resolve(user),
      then: (resolve, reject) => Promise.resolve(user).then(resolve, reject),
    };
  };

  User.find = (filter) => ({
    select: () => ({
      sort: () => ({
        lean: async () => Array.from(usersMap.values()).map(u => ({
          _id: u._id,
          name: u.name,
          email: u.email,
          phone: u.phone,
          role: u.role,
          active: u.active,
          requirePasswordChange: u.requirePasswordChange,
          lastLoginAt: u.lastLoginAt,
          createdAt: u.createdAt,
          updatedAt: u.updatedAt,
        })),
      }),
    }),
  });

  AuthSession.updateMany = async (query, update) => {
    let count = 0;
    for (const s of sessionsMap.values()) {
      if (String(s.user) === String(query.user) && (query.revokedAt === null ? !s.revokedAt : true)) {
        Object.assign(s, update.$set);
        count++;
      }
    }
    return { modifiedCount: count };
  };

  try {
    // 1. Create Staff
    let createdDoc;
    const originalSave = User.prototype.save;
    User.prototype.save = async function () {
      if (!this._id) this._id = new mongoose.Types.ObjectId();
      this.id = String(this._id);
      this.createdAt = this.createdAt || new Date();
      this.updatedAt = new Date();
      usersMap.set(String(this._id), this);
      createdDoc = this;
      return this;
    };

    const created = await staffService.createStaff({
      name: 'Rohan Verma',
      email: 'rohan@edufinix.com',
      phone: '+91 98765 43210',
      password: 'initial-temporary-pass',
      role: 'salesperson',
      requirePasswordChange: true,
    });

    assert.equal(created.name, 'Rohan Verma');
    assert.equal(created.email, 'rohan@edufinix.com');
    assert.equal(created.role, 'salesperson');
    assert.equal(created.active, true);
    assert.equal(created.requirePasswordChange, true);
    assert.ok(createdDoc.passwordHash);
    assert.equal(JSON.stringify(created).includes('passwordHash'), false);

    // 2. Edit Staff
    const updated = await staffService.updateStaff(created.id, {
      name: 'Rohan V.',
      phone: '+91 98765 00000',
    });
    assert.equal(updated.name, 'Rohan V.');
    assert.equal(updated.phone, '+91 98765 00000');

    // 3. Deactivate Staff
    const adminId = new mongoose.Types.ObjectId();
    const deactivated = await staffService.setStaffActive(created.id, false, adminId);
    assert.equal(deactivated.active, false);
    assert.equal(createdDoc.tokenVersion, 1);

    // 4. Reactivate Staff
    const reactivated = await staffService.setStaffActive(created.id, true, adminId);
    assert.equal(reactivated.active, true);
    // Reactivation does NOT decrement tokenVersion
    assert.equal(createdDoc.tokenVersion, 1);

    // 5. Reset Password
    const reset = await staffService.resetStaffPassword(created.id, 'brand-new-secure-password', { requirePasswordChange: true });
    assert.equal(reset.requirePasswordChange, true);
    assert.equal(createdDoc.tokenVersion, 2);
    assert.equal(await createdDoc.verifyPassword('brand-new-secure-password'), true);

    // 6. Test Temporary Password Acceptance: short password, phone, and email
    const staffPhonePass = await staffService.createStaff({
      name: 'Phone User',
      email: 'phoneuser@edufinix.com',
      phone: '+91 98765 11111',
      password: '+91 98765 11111', // Phone as temporary password
      role: 'salesperson',
    });
    assert.equal(staffPhonePass.requirePasswordChange, true);

    const staffEmailPass = await staffService.createStaff({
      name: 'Email User',
      email: 'emailuser@edufinix.com',
      phone: '+91 98765 22222',
      password: 'emailuser@edufinix.com', // Email as temporary password
      role: 'salesperson',
    });
    assert.equal(staffEmailPass.requirePasswordChange, true);

    const staffShortPass = await staffService.createStaff({
      name: 'Short Pass User',
      email: 'shortpass@edufinix.com',
      phone: '+91 98765 33333',
      password: 'short', // 5-char short temporary password
      role: 'salesperson',
    });
    assert.equal(staffShortPass.requirePasswordChange, true);

    // Reject empty temporary password (< 1 byte)
    await assert.rejects(
      () => staffService.createStaff({
        name: 'Empty Pass',
        email: 'empty@edufinix.com',
        phone: '+91 98765 44444',
        password: '',
      }),
      (err) => err.code === 'INVALID_PASSWORD'
    );

    // Reject temporary password > 72 bytes
    await assert.rejects(
      () => staffService.createStaff({
        name: 'Too Long Pass',
        email: 'toolong@edufinix.com',
        phone: '+91 98765 55555',
        password: 'a'.repeat(73),
      }),
      (err) => err.code === 'INVALID_PASSWORD'
    );

    User.prototype.save = originalSave;
  } finally {
    User.findOne = originalFindOne;
    User.findById = originalFindById;
    User.find = originalFind;
    AuthSession.updateMany = originalSessionUpdateMany;
  }
});

test('RBAC authorization: Staff and Founder cannot access Admin staff management endpoints', async () => {
  const app = createApp(loadConfig(process.env));
  const salespersonId = '507f1f77bcf86cd799439011';
  const founderId = '507f1f77bcf86cd799439022';
  const adminId = '507f1f77bcf86cd799439033';

  const salespersonToken = signAccessToken({ id: salespersonId, role: 'salesperson', tokenVersion: 0 });
  const founderToken = signAccessToken({ id: founderId, role: 'founder', tokenVersion: 0 });
  const adminToken = signAccessToken({ id: adminId, role: 'admin', tokenVersion: 0 });

  const originalFindOne = User.findOne;
  User.findOne = (query) => {
    let role = 'salesperson';
    if (query._id === founderId) role = 'founder';
    if (query._id === adminId) role = 'admin';
    return {
      select: () => Promise.resolve({
        _id: query._id,
        id: query._id,
        name: 'User',
        email: 'user@example.com',
        role,
        active: true,
        tokenVersion: 0,
      }),
    };
  };

  try {
    // Salesperson attempting staff endpoints -> 403 Forbidden
    const spList = await invoke(app, {
      path: '/api/v1/users/staff',
      headers: { authorization: `Bearer ${salespersonToken}` },
    });
    assert.equal(spList.status, 403);

    const spCreate = await invoke(app, {
      method: 'POST',
      path: '/api/v1/users/staff',
      body: { name: 'Hack', email: 'hack@test.com', password: 'password123456' },
      headers: { authorization: `Bearer ${salespersonToken}` },
    });
    assert.equal(spCreate.status, 403);

    // Founder attempting staff creation / modification -> 403 Forbidden
    const fCreate = await invoke(app, {
      method: 'POST',
      path: '/api/v1/users/staff',
      body: { name: 'FounderStaff', email: 'f@test.com', password: 'password123456' },
      headers: { authorization: `Bearer ${founderToken}` },
    });
    assert.equal(fCreate.status, 403);

    const fDeactivate = await invoke(app, {
      method: 'PATCH',
      path: '/api/v1/users/staff/507f1f77bcf86cd799439011/active',
      body: { active: false },
      headers: { authorization: `Bearer ${founderToken}` },
    });
    assert.equal(fDeactivate.status, 403);

    // Founder CAN view assignees list for reports
    const originalFind = User.find;
    User.find = () => ({
      select: () => ({ sort: () => ({ lean: async () => [] }) }),
    });
    const fAssignees = await invoke(app, {
      path: '/api/v1/users/assignees',
      headers: { authorization: `Bearer ${founderToken}` },
    });
    assert.equal(fAssignees.status, 200);

    // Admin CAN view staff list
    const aList = await invoke(app, {
      path: '/api/v1/users/staff',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    assert.equal(aList.status, 200);
    User.find = originalFind;
  } finally {
    User.findOne = originalFindOne;
  }
});

test('Deactivated staff: cannot log in and existing access tokens with old tokenVersion are revoked', async () => {
  const app = createApp(loadConfig(process.env));
  const staffUserId = '507f1f77bcf86cd799439044';

  const originalFindOne = User.findOne;

  // 1. Inactive user lookup returns null for active: true
  User.findOne = (query) => {
    if (query.active === true) {
      // Simulate user is deactivated
      return { select: () => Promise.resolve(null) };
    }
    return { select: () => Promise.resolve(null) };
  };

  try {
    // Login fails for deactivated user
    const goodOrigin = { origin: process.env.CLIENT_ORIGIN, 'x-edufinix-request': '1' };
    const loginAttempt = await invoke(app, {
      method: 'POST',
      path: '/api/v1/auth/login',
      body: { email: 'deactivated@edufinix.com', password: 'valid-password-here' },
      headers: goodOrigin,
    });
    assert.equal(loginAttempt.status, 401);

    // 2. Token version mismatch (revoked session)
    User.findOne = (query) => {
      return {
        select: () => Promise.resolve({
          _id: staffUserId,
          id: staffUserId,
          name: 'Deactivated User',
          email: 'user@edufinix.com',
          role: 'salesperson',
          active: true,
          tokenVersion: 2, // Backend bumped tokenVersion
        }),
      };
    };

    // Stale token has tokenVersion: 1
    const staleToken = signAccessToken({ id: staffUserId, role: 'salesperson', tokenVersion: 1 });
    const staleReq = await invoke(app, {
      path: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${staleToken}` },
    });
    assert.equal(staleReq.status, 401);
    assert.equal(staleReq.body.error.code, 'SESSION_REVOKED');
  } finally {
    User.findOne = originalFindOne;
  }
});

test('Password change flow: updates password, clears requirePasswordChange, and bumps tokenVersion', async () => {
  const staffUserId = '507f1f77bcf86cd799439055';
  let currentActivePass = 'temp-password-123';
  let userRecord = {
    _id: staffUserId,
    id: staffUserId,
    name: 'Temporary User',
    email: 'temp@edufinix.com',
    role: 'salesperson',
    active: true,
    requirePasswordChange: true,
    tokenVersion: 0,
    passwordHash: 'dummy',
    async verifyPassword(pass) { return pass === currentActivePass; },
    async setPassword(pass) {
      currentActivePass = pass;
      this.passwordHash = `hashed:${pass}`;
    },
    async save() { return this; },
  };

  const originalFindOne = User.findOne;
  const originalUpdateMany = AuthSession.updateMany;
  User.findOne = () => ({
    select: async () => userRecord,
  });
  AuthSession.updateMany = async () => ({ modifiedCount: 1 });

  try {
    const result = await authService.changePassword({
      userId: staffUserId,
      currentPassword: 'temp-password-123',
      newPassword: 'my-new-secure-permanent-password',
    });

    assert.equal(result.user.requirePasswordChange, false);
    assert.equal(userRecord.requirePasswordChange, false);
    assert.equal(userRecord.tokenVersion, 1);
    assert.equal(userRecord.passwordHash, 'hashed:my-new-secure-permanent-password');

    // Reject wrong current password
    await assert.rejects(
      () => authService.changePassword({
        userId: staffUserId,
        currentPassword: 'wrong-password',
        newPassword: 'another-password-123',
      }),
      (err) => err.code === 'INVALID_CURRENT_PASSWORD'
    );

    // Reject permanent password shorter than 12 characters
    await assert.rejects(
      () => authService.changePassword({
        userId: staffUserId,
        currentPassword: 'my-new-secure-permanent-password',
        newPassword: 'short-pass',
      }),
      (err) => err.code === 'INVALID_PASSWORD'
    );

    // Reject permanent password matching email
    await assert.rejects(
      () => authService.changePassword({
        userId: staffUserId,
        currentPassword: 'my-new-secure-permanent-password',
        newPassword: 'temp@edufinix.com',
      }),
      (err) => err.code === 'PASSWORD_MATCHES_EMAIL'
    );

    // Reject permanent password matching phone
    userRecord.phone = '+91 98765 00000';
    await assert.rejects(
      () => authService.changePassword({
        userId: staffUserId,
        currentPassword: 'my-new-secure-permanent-password',
        newPassword: '+91 98765 00000',
      }),
      (err) => err.code === 'PASSWORD_MATCHES_PHONE'
    );
  } finally {
    User.findOne = originalFindOne;
    AuthSession.updateMany = originalUpdateMany;
  }
});
