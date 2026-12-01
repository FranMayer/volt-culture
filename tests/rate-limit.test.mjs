/**
 * Fail-open del rate limit: si Redis no responde, applyRateLimit deja pasar.
 * Uso: node --experimental-strip-types tests/rate-limit.test.mjs
 * (no toca Upstash real: host .invalid)
 */
process.env.UPSTASH_REDIS_REST_URL = 'https://does-not-exist.invalid';
process.env.UPSTASH_REDIS_REST_TOKEN = 'dummy';
process.env.VERCEL_ENV = 'production';

const { applyRateLimit } = await import('../lib/server/rate-limit.ts');

let status = null;
const res = {
    setHeader() {},
    status(code) { status = code; return { json() {} }; }
};
const req = { headers: { 'x-forwarded-for': '1.2.3.4' }, socket: {} };

let failed = 0;
for (const key of ['create-preference', 'welcome-email', 'public-default']) {
    status = null;
    const ok = await applyRateLimit(req, res, key);
    if (ok !== true || status !== null) { console.error(`FAIL — ${key}: ok=${ok} status=${status}`); failed++; }
}
if (failed) process.exit(1);
console.log('rate-limit tests OK');
