// Sanitizado del nombre en welcome-email. Extrae los helpers del fuente (el endpoint importa '@/...').
import fs from 'node:fs';
import assert from 'node:assert/strict';

const src = fs.readFileSync(new URL('../pages/api/welcome-email.js', import.meta.url), 'utf8');
const code = src.slice(src.indexOf('function escapeHtml'), src.indexOf('export default'));
const { escapeHtml, normalizeName } = new Function(`${code}; return { escapeHtml, normalizeName };`)();

assert.equal(escapeHtml('<a href="x">'), '&lt;a href=&quot;x&quot;&gt;');
assert.equal(normalizeName('  Juan\n\n  Perez\t'), 'Juan Perez');
assert.equal(normalizeName('a'.repeat(100)).length, 40);
assert.equal(normalizeName(' \n '), '');
console.log('welcome-email: OK');

// Handler: el name del body solo se usa con email verificado (si no, es input de un tercero).
const handlerSrc = src.replace(/^import .*$/gm, '').replace('export default async function handler', 'async function handler');
async function run(emailVerified) {
    let sent;
    const deps = {
        Resend: class {},
        FieldValue: { serverTimestamp: () => 0 },
        adminAuth: () => ({ verifyIdToken: async () => ({ uid: 'u', email: 'a@b.com', email_verified: emailVerified }) }),
        adminDb: () => ({ collection: () => ({ doc: () => ({ create: async () => {}, delete: async () => {} }) }) }),
        applyRateLimit: async () => true,
        sendMail: async (_r, m) => { sent = m; },
        MAIL_FROM: 'x',
    };
    process.env.RESEND_API_KEY = 'k';
    const fn = new Function(...Object.keys(deps), `${handlerSrc}; return handler;`)(...Object.values(deps));
    const res = { status() { return this; }, json() { return this; } };
    await fn({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { email: 'a@b.com', name: 'visita estafa.com' } }, res);
    return sent;
}
const unverified = await run(false);
assert.ok(!unverified.subject.includes('estafa') && !unverified.html.includes('estafa'));
assert.equal(unverified.subject, '¡Bienvenido/a a VOLT!');
const verified = await run(true);
assert.ok(verified.subject.includes('estafa.com') && verified.html.includes('estafa.com'));
console.log('welcome-email handler: OK');
