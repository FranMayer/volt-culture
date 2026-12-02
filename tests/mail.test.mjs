// Helper de mail + plantillas del pedido por transferencia. Sin red, sin Resend real.
import assert from 'node:assert/strict';
import { sendMail, normalizeEmail } from '../lib/server/mail.js';
import { buildTransferCustomerEmail, buildTransferAdminEmail, sendTransferEmails } from '../lib/server/transfer-emails.js';
import { TRANSFER_BANK, WHATSAPP_NUMBER } from '../lib/bank-info.js';

// sendMail
const fake = (impl) => ({ emails: { send: impl } });
await assert.rejects(sendMail(fake(async () => ({ data: null, error: { message: 'boom' } })), {}), /boom/);
await assert.rejects(sendMail(fake(() => new Promise(() => {})), {}, 30), /Timeout/);
assert.deepEqual((await sendMail(fake(async () => ({ data: { id: 1 }, error: null })), {})).data, { id: 1 });

// normalizeEmail
assert.equal(normalizeEmail('  Juan@Gmail.COM ').email, 'juan@gmail.com');
assert.equal(normalizeEmail('nombre+tag@dominio.com.ar').email, 'nombre+tag@dominio.com.ar');
for (const bad of ['a@b.com,c@d.com', 'a b@c.com', '<a@b.com>', 'a@b.com\nbcc:x@y.com', 'a@b', '', null, 'a@b.com;c@d.com', 'Juan <a@b.com>'])
    assert.ok(normalizeEmail(bad).error, `debería rechazar: ${bad}`);

// mail al cliente
const order = {
    orderId: 'VOLT-ABC123', customerName: '<img src=x onerror=alert(1)>\n' + 'x'.repeat(80), total: 45000,
    items: [{ title: 'Remera <b>Pro</b>', quantity: 2, variantColor: 'Negro', variantSize: 'M' }],
    shippingLabel: 'Andreani / Interior', shippingType: 'andreani',
};
const { subject, html } = buildTransferCustomerEmail(order, TRANSFER_BANK, WHATSAPP_NUMBER);
assert.ok(subject.includes('VOLT-ABC123'));
assert.ok(!html.includes('<img'), 'nombre sin escapar');
assert.ok(html.includes('&lt;img'));
assert.ok(!html.includes('x'.repeat(41)), 'nombre sin recortar');
assert.ok(html.includes('$45.000'));
assert.ok(html.includes(TRANSFER_BANK.cbu) && html.includes(TRANSFER_BANK.alias));
assert.ok(!html.includes('CUIT'), 'no debe incluir documento');
assert.ok(html.includes('Remera &lt;b&gt;Pro&lt;/b&gt;'));
assert.ok(html.includes(`wa.me/${WHATSAPP_NUMBER}`) && html.includes('VOLT-ABC123'));
const withAddr = buildTransferCustomerEmail({ ...order, address: { street: 'Calle Secreta 123' } }, TRANSFER_BANK, WHATSAPP_NUMBER);
assert.ok(!withAddr.html.includes('Secreta'), 'no debe incluir dirección');

// mail al admin
const adm = { ...order, email: 'a@b.com', phone: '351', address: { street: 'Calle 1', city: 'Cba', province: 'Córdoba', postalCode: '5000' } };
assert.ok(buildTransferAdminEmail(adm, true).html.includes('avisale vos'));
assert.ok(!buildTransferAdminEmail(adm, false).html.includes('avisale vos'));
assert.ok(buildTransferAdminEmail(adm, false).html.includes('Calle 1'));
// email: apóstrofo ok; dominios con puntos vacíos no
assert.equal(normalizeEmail("D'Angelo@Empresa.com").email, "d'angelo@empresa.com");
for (const bad of ['a@b..com', 'juan@gmail.com.', 'a@.com']) assert.ok(normalizeEmail(bad).error, `debería rechazar: ${bad}`);

// nombre con pinta de URL -> "Cliente VOLT"; nombres normales pasan
const nm = (n) => buildTransferCustomerEmail({ ...order, customerName: n }, TRANSFER_BANK, WHATSAPP_NUMBER).html;
for (const bad of ['evil.com', 'http://evil.com/x', 'visitá evil.com ya', 'a/b']) {
    assert.ok(nm(bad).includes('Hola Cliente VOLT,'), `debería ocultar: ${bad}`);
}
for (const ok of ['Juan P. Gómez', 'Ma. Laura']) assert.ok(nm(ok).includes(`Hola ${ok},`), `debería pasar: ${ok}`);

// sendTransferEmails nunca lanza, ni siquiera si crear el cliente de Resend lanza
process.env.RESEND_API_KEY = 'malformada';
const o = { orderId: 'VOLT-X', customerName: 'Ana', email: 'a@b.com', phone: '1', total: 1, items: [], adminItems: [], shipping: { type: 'cordoba' }, shippingLabel: 'Córdoba' };
await sendTransferEmails(o, () => { throw new Error('API key malformada'); });
// y si el del cliente falla, el del admin sale con la advertencia
const sent = [];
await sendTransferEmails(o, () => ({ emails: { send: async (p) => { sent.push(p); return p.to === 'a@b.com' ? { error: { message: 'x' } } : { data: {} }; } } }));
assert.equal(sent.length, 2);
assert.ok(sent[1].html.includes('avisale vos'));
console.log('mail: OK');
