// Plantillas de los mails al crear un pedido por transferencia. Funciones puras
// (sin alias '@/') para poder testearlas con node. Estilo igual a notify-status.
import { escapeHtml, normalizeName, sendMail, ADMIN_SALE_EMAIL, MAIL_FROM } from './mail.js';
import { TRANSFER_BANK, WHATSAPP_NUMBER } from '../bank-info.js';

const WRAP = 'background:#0b0b0b;color:#f2f2f2;padding:32px 24px;font-family:Arial,Helvetica,sans-serif;line-height:1.6;max-width:560px;margin:0 auto;';
const H2 = 'margin:16px 0 8px 0;color:#c1121f;font-size:16px;';
const money = (n) => `$${Number(n || 0).toLocaleString('es-AR')}`;

function itemsHtml(items) {
    if (!items.length) return '<li>Sin detalle de productos</li>';
    return items.map((i) => {
        const bits = [];
        if (i.variantColor) bits.push(`Color: ${escapeHtml(i.variantColor)}`);
        if (i.variantSize) bits.push(`Talle: ${escapeHtml(i.variantSize)}`);
        const extra = bits.length ? ` <span style="color:#bdbdbd;">(${bits.join(' · ')})</span>` : '';
        return `<li style="margin:0 0 6px 0;">${escapeHtml(i.title || 'Producto')}${extra} ×${Number(i.quantity || 1)}</li>`;
    }).join('');
}

/**
 * order: { orderId, customerName, total, items:[{title,quantity,variantColor?,variantSize?}],
 *          shippingLabel, shippingType }
 * Abuso: el endpoint es público y el destinatario lo elige quien llama, así que
 * acá no entra texto libre útil para phishing: ni dirección ni teléfono, nombre a
 * una línea recortado, y los títulos/variantes los resuelve el endpoint desde Firestore.
 */
export function buildTransferCustomerEmail(order, bank, whatsappNumber) {
    const id = escapeHtml(order.orderId);
    let rawName = normalizeName(order.customerName);
    // Anti-phishing: un "nombre" con pinta de URL ("evil.com", "http://...") no se muestra.
    if (/[\/:]|\.\p{L}/u.test(rawName)) rawName = '';
    const name = escapeHtml(rawName) || 'Cliente VOLT';
    const waText = `Hola! Te envío el comprobante de transferencia del pedido ${order.orderId}`;
    const waUrl = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(waText)}`;
    const coord = order.shippingType === 'andreani'
        ? '<p style="margin:0 0 8px 0;color:#bdbdbd;font-size:13px;">El costo del envío se coordina aparte por WhatsApp.</p>'
        : '';
    const row = (k, v) => `<p style="margin:0 0 4px 0;"><strong>${k}:</strong> ${escapeHtml(v)}</p>`;

    return {
        subject: `Recibimos tu pedido VOLT #${order.orderId} — falta tu transferencia`,
        html: `
<div style="${WRAP}">
    <h1 style="margin:0 0 16px 0;color:#c1121f;font-size:22px;letter-spacing:0.05em;">⚡ VOLT</h1>
    <p style="margin:0 0 16px 0;font-size:16px;">Hola ${name}, recibimos tu pedido. <strong>Se confirma cuando se acredita el pago</strong>; hasta entonces no lo preparamos.</p>
    <p style="margin:0 0 8px 0;"><strong>Número de orden:</strong> ${id}</p>
    <p style="margin:0 0 16px 0;font-size:18px;"><strong>Total a transferir:</strong> ${money(order.total)}</p>
    <h2 style="${H2}">Datos bancarios</h2>
    ${row('Banco', bank.banco)}${row('Cuenta', bank.cuenta)}${row('CBU', bank.cbu)}${row('Alias', bank.alias)}${row('Titular', bank.titular)}
    <p style="margin:16px 0;">Cuando transfieras, mandanos el comprobante por WhatsApp: <a href="${waUrl}" style="color:#c1121f;text-decoration:underline;">enviar comprobante</a></p>
    <h2 style="${H2}">Envío</h2>
    <p style="margin:0 0 8px 0;">${escapeHtml(order.shippingLabel)}</p>
    ${coord}
    <h2 style="${H2}">Productos</h2>
    <ul style="margin:0 0 24px 18px;padding:0;">${itemsHtml(order.items || [])}</ul>
    <p style="margin:0 0 8px 0;color:#888;font-size:12px;">Si no hiciste este pedido, ignorá este mail.</p>
    <p style="margin:0;color:#888;font-size:12px;">VOLT — Motorsport Culture · voltculture.com.ar</p>
</div>`
    };
}

/**
 * order: { orderId, customerName, email, phone, total, items, shippingLabel, address? }
 * customerMailFailed: agrega la advertencia visible para que el admin avise al cliente.
 */
export function buildTransferAdminEmail(order, customerMailFailed) {
    const a = order.address;
    const addr = a
        ? `<p style="margin:0 0 4px 0;"><strong>Dirección:</strong> ${escapeHtml(a.street)}, ${escapeHtml(a.city)}, ${escapeHtml(a.province)} (CP ${escapeHtml(a.postalCode)})</p>`
        : '';
    const warn = customerMailFailed
        ? '<p style="margin:0 0 16px 0;padding:12px;background:#3a0a0e;border:1px solid #c1121f;">⚠️ No pudimos confirmar el envío del mail al cliente — avisale vos.</p>'
        : '';
    const row = (k, v) => `<p style="margin:0 0 8px 0;"><strong>${k}:</strong> ${escapeHtml(v || '-')}</p>`;

    return {
        subject: `🕐 Transferencia pendiente — Orden #${order.orderId}`,
        html: `
<div style="${WRAP}">
    <h1 style="margin:0 0 12px 0;color:#c1121f;font-size:22px;">Pedido por transferencia — pendiente de pago</h1>
    <p style="margin:0 0 16px 0;color:#bdbdbd;">Todavía NO está pagado. Confirmalo desde el panel cuando se acredite.</p>
    ${warn}
    ${row('Orden', order.orderId)}${row('Cliente', order.customerName)}${row('Email', order.email)}${row('Teléfono', order.phone)}
    <p style="margin:0 0 16px 0;"><strong>Total:</strong> ${money(order.total)}</p>
    <h2 style="${H2}">Envío</h2>
    <p style="margin:0 0 4px 0;">${escapeHtml(order.shippingLabel)}</p>
    ${addr}
    <h2 style="${H2}">Productos</h2>
    <ul style="margin:0 0 16px 18px;padding:0;">${itemsHtml(order.items || [])}</ul>
    <p style="margin:0;color:#888;font-size:12px;">VOLT — voltculture.com.ar</p>
</div>`
    };
}

/**
 * Cliente primero, admin después; si el del cliente falla, el del admin lo avisa.
 * NUNCA lanza (la orden ya está guardada): todo el cuerpo, incluido crear el cliente
 * de Resend, va protegido. createResend se inyecta para poder testearlo sin red.
 * o: { orderId, customerName, email, phone, total, items, adminItems, shipping, shippingLabel }
 */
export async function sendTransferEmails(o, createResend) {
    try {
        if (!process.env.RESEND_API_KEY) {
            console.warn(`[create-transfer-order] Sin RESEND_API_KEY — mails omitidos (orden ${o.orderId})`);
            return;
        }
        const resend = createResend(process.env.RESEND_API_KEY);
        let customerMailFailed = false;
        try {
            const { subject, html } = buildTransferCustomerEmail(
                { orderId: o.orderId, customerName: o.customerName, total: o.total, items: o.items, shippingLabel: o.shippingLabel, shippingType: o.shipping.type },
                TRANSFER_BANK,
                WHATSAPP_NUMBER
            );
            await sendMail(resend, { from: MAIL_FROM, to: o.email, subject, html });
        } catch (e) {
            customerMailFailed = true;
            console.error(`[create-transfer-order] Mail al cliente falló (orden ${o.orderId}):`, e.message);
        }
        const { subject, html } = buildTransferAdminEmail(
            {
                orderId: o.orderId, customerName: o.customerName, email: o.email, phone: o.phone, total: o.total,
                // Al admin le llega lo que pidió el cliente (variantes tal cual, escapadas).
                items: o.adminItems.map((i, idx) => ({ ...i, title: o.items[idx]?.title || i.title })),
                shippingLabel: o.shippingLabel, address: o.shipping.address
            },
            customerMailFailed
        );
        await sendMail(resend, { from: MAIL_FROM, to: ADMIN_SALE_EMAIL, subject, html });
    } catch (e) {
        console.error(`[create-transfer-order] Mails no enviados (orden ${o.orderId}):`, e.message);
    }
}
