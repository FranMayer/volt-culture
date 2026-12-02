// Corre el snippet REAL de GA4 de app/layout.tsx en node:vm.
// Uso: node tests/analytics-snippet.test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../app/layout.tsx', import.meta.url), 'utf8');
const m = src.match(/__html: String\.raw`([\s\S]*?)`/);
assert.ok(m, 'no se encontró el snippet en app/layout.tsx');
const snippet = m[1];

function run(hostname, webdriver) {
    const ctx = { location: { hostname }, navigator: { webdriver } };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(snippet, ctx);
    assert.ok(ctx.dataLayer.length >= 2, 'el dataLayer se llena igual');
    return ctx['ga-disable-G-V8T1VZYLVB'] === true;
}

for (const h of ['www.voltculture.com.ar', 'voltculture.com.ar']) assert.equal(run(h, false), false, `${h} debe medir`);
for (const h of ['x.vercel.app', 'localhost', 'voltculture.com.ar.evil.com']) assert.equal(run(h, false), true, `${h} debe estar deshabilitado`);
assert.equal(run('voltculture.com.ar', true), true, 'webdriver deshabilita');
console.log('analytics-snippet.test.mjs OK');
