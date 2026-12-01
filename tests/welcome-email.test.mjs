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
