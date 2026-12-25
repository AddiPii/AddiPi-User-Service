import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';

process.env.COSMOS_ENDPOINT = 'https://localhost:8081/';
process.env.COSMOS_KEY = 'C2y6yDjf5/R+ob0N8A7Cgv30VRDJIWEHLM+4QDU5DE2nQ9nDuVTqobD4b8mGGyPMbIZnqyMsEcaGQy67XIw/Jw==';
process.env.AUTH_SERVICE_URL = 'http://auth.test';

const requireAuthMod = await import('../dist/middleware/requireAuth.js');
const requireAdminMod = await import('../dist/middleware/requireAdmin.js');
const requireAuth = requireAuthMod.default?.default ?? requireAuthMod.default ?? requireAuthMod;
const requireAdmin = requireAdminMod.default?.default ?? requireAdminMod.default ?? requireAdminMod;

function createMockRes() {
  const res = {
    statusCode: 200,
    body: undefined,
    status(code) {
      res.statusCode = code;
      return res;
    },
    json(payload) {
      res.body = payload;
      return res;
    },
  };
  return res;
}

const originalFetch = globalThis.fetch;

describe('User-Service auth & admin middleware', () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('requireAuth rejects missing Authorization header with 401', async () => {
    const req = { headers: {} };
    const res = createMockRes();
    let nextCalled = false;

    await requireAuth(req, res, () => { nextCalled = true; });

    assert.equal(nextCalled, false);
    assert.equal(res.statusCode, 401);
    assert.deepEqual(res.body, { error: 'Missing authentication token' });
  });

  it('requireAuth forwards token to Auth Service, sets req.user, and calls next()', async () => {
    const user = { userId: 'u-1', email: 'u@example.com', role: 'user' };
    let capturedCall = null;
    globalThis.fetch = async (url, init) => {
      capturedCall = { url, init };
      return {
        ok: true,
        async json() {
          return { valid: true, user };
        },
      };
    };

    const req = { headers: { authorization: 'Bearer valid-token' } };
    const res = createMockRes();
    let nextCalled = false;

    await requireAuth(req, res, () => { nextCalled = true; });

    assert.equal(nextCalled, true);
    assert.deepEqual(req.user, user);
    assert.equal(capturedCall.url, 'http://auth.test/auth/verify');
    assert.equal(capturedCall.init.method, 'POST');
    assert.equal(capturedCall.init.headers.Authorization, 'Bearer valid-token');
  });

  it('requireAuth responds 401 when Auth Service returns non-OK or fetch throws', async () => {
    globalThis.fetch = async () => ({
      ok: false,
      async json() { return { error: 'Invalid token' }; },
    });

    const res1 = createMockRes();
    let next1 = false;
    await requireAuth({ headers: { authorization: 'Bearer bad' } }, res1, () => { next1 = true; });
    assert.equal(next1, false);
    assert.equal(res1.statusCode, 401);
    assert.deepEqual(res1.body, { error: 'Invalid authentication token' });

    globalThis.fetch = async () => { throw new Error('network down'); };
    const res2 = createMockRes();
    let next2 = false;
    await requireAuth({ headers: { authorization: 'Bearer bad' } }, res2, () => { next2 = true; });
    assert.equal(next2, false);
    assert.equal(res2.statusCode, 401);
  });

  it('requireAdmin enforces admin role', () => {
    const resMissing = createMockRes();
    let nextMissing = false;
    requireAdmin({}, resMissing, () => { nextMissing = true; });
    assert.equal(nextMissing, false);
    assert.equal(resMissing.statusCode, 403);
    assert.deepEqual(resMissing.body, { error: 'Admin access required' });

    const resUser = createMockRes();
    let nextUser = false;
    requireAdmin({ user: { role: 'user' } }, resUser, () => { nextUser = true; });
    assert.equal(nextUser, false);
    assert.equal(resUser.statusCode, 403);

    const resAdmin = createMockRes();
    let nextAdmin = false;
    requireAdmin({ user: { role: 'admin' } }, resAdmin, () => { nextAdmin = true; });
    assert.equal(nextAdmin, true);
  });
});
