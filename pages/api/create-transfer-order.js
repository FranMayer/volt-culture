/**
 * VOLT Store — Orden por transferencia bancaria.
 *
 * Crea una orden en Firestore con status `pending_transfer` y valida
 * disponibilidad server-side. La confirmación se dispara cuando el admin
 * marca la orden como `paid` desde el panel (ver pages/api/notify-status.js).
 *
 * No integra Mercado Pago. Al crear, manda (best-effort, con await) un mail al
 * cliente con los datos para transferir y otro al admin avisando que hay un
 * pedido pendiente; un fallo de mail nunca hace fallar la creación.
 *
 * Variables de entorno (Vercel / hosting):
 *   FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL, FIREBASE_PRIVATE_KEY
 *   RESEND_API_KEY (opcional: sin ella no se mandan los mails)
 */

import { FieldValue } from 'firebase-admin/firestore';
import { adminDb } from '@/lib/firebase/admin';
import { isAvailable, MAX_QTY_PER_LINE } from '@/lib/catalog-helpers';
import { applyRateLimit } from '@/lib/server/rate-limit';
import { SHIPPING_CONFIG } from '@/lib/shipping-config';
import { normalizeCouponCode, isCouponValid, computeCouponDiscount } from '@/lib/server/coupons';
import { computePromo2x1 } from '@/lib/promo2x1';
import { Resend } from 'resend';
import { normalizeEmail } from '@/lib/server/mail';
import { sendTransferEmails } from '@/lib/server/transfer-emails';

// Los dos mails suman hasta 10 s después de guardar la orden: un corte por el
// límite default dejaría la orden creada y el cliente reintentando (duplicado).
export const config = {
    maxDuration: 30
};

const TRANSFER_DISCOUNT_RATE = 0.10;

function generateOrderId() {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    let token = '';
    for (let i = 0; i < 6; i++) {
        token += chars[Math.floor(Math.random() * chars.length)];
    }
    return `VOLT-${token}`;
}

const SHIPPING_OPTIONS = new Set(Object.keys(SHIPPING_CONFIG));

function resolveShippingOption(shippingOption) {
    const option = String(shippingOption || '')
        .trim()
        .toLowerCase();
    if (!SHIPPING_OPTIONS.has(option)) {
        return {
            error:
                option === ''
                    ? 'Elegí una opción de envío en el paso 2 del checkout.'
                    : `Opción de envío inválida: "${shippingOption}". Usá cordoba o andreani.`
        };
    }
    if (option === 'cordoba') {
        const cost = SHIPPING_CONFIG.cordoba.cost;
        return {
            shipping: { type: 'cordoba', cost },
            shippingCost: cost
        };
    }
    return {
        shipping: {
            type: 'andreani',
            cost: SHIPPING_CONFIG.andreani.cost,
            note: SHIPPING_CONFIG.andreani.note
        },
        // Andreani: el costo real se coordina por WhatsApp. No sumamos al total.
        shippingCost: 0
    };
}

function normalizeAndreaniAddress(address) {
    if (!address || typeof address !== 'object' || Array.isArray(address)) {
        return { error: 'Para envío Andreani completá la dirección de entrega.' };
    }
    const street = String(address.street || '').trim();
    const city = String(address.city || '').trim();
    const province = String(address.province || '').trim();
    const postalCode = String(address.postalCode || '').trim();
    if (!street || !city || !province || !postalCode) {
        return {
            error:
                'Para envío Andreani completá calle y número, ciudad, provincia y código postal.'
        };
    }
    return {
        address: { street, city, province, postalCode }
    };
}

const ALLOWED_ORIGINS = new Set([
    'https://voltculture.com.ar',
    'https://www.voltculture.com.ar',
    'http://localhost:3000'
]);

function applyCors(req, res) {
    const origin = req.headers.origin;
    if (!origin || !ALLOWED_ORIGINS.has(origin)) {
        return false;
    }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    return true;
}

export default async function handler(req, res) {
    if (!applyCors(req, res)) {
        return res.status(403).json({ error: 'Origin no permitido' });
    }

    if (req.method === 'OPTIONS') return res.status(200).end();
    if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
    // Reutilizamos el bucket de create-preference: ambos crean órdenes, mismo perfil de abuso.
    if (!(await applyRateLimit(req, res, 'create-preference'))) return;

    try {
        let body = req.body;
        if (typeof body === 'string') {
            try { body = JSON.parse(body); } catch { body = {}; }
        }
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            body = {};
        }

        const items = body.items;
        const customer = body.customer;
        const shippingOption = body.shippingOption ?? body.shipping?.type;

        if (!items || !Array.isArray(items) || items.length === 0) {
            return res.status(400).json({ error: 'El carrito está vacío' });
        }
        if (!customer?.name || !customer?.phone || !customer?.email) {
            return res.status(400).json({ error: 'Faltan datos del cliente (nombre, teléfono y email)' });
        }
        const emailNorm = normalizeEmail(customer.email);
        if (emailNorm.error) {
            return res.status(400).json({ error: emailNorm.error });
        }
        const customerEmail = emailNorm.email;
        const dni = String(customer?.dni || '').trim();
        if (!/^\d{7,8}$/.test(dni)) {
            return res.status(400).json({ error: 'DNI inválido: debe tener 7 u 8 dígitos, sin puntos ni espacios.' });
        }

        const shipNorm = resolveShippingOption(shippingOption);
        if (shipNorm.error) {
            return res.status(400).json({ error: shipNorm.error });
        }
        const shipping = shipNorm.shipping;
        const shippingCost = shipNorm.shippingCost;

        if (shipping.type === 'andreani') {
            const addressInput = body.shipping?.address ?? body.shippingAddress;
            const addrNorm = normalizeAndreaniAddress(addressInput);
            if (addrNorm.error) {
                return res.status(400).json({ error: addrNorm.error });
            }
            shipping.address = addrNorm.address;
        }

        const normalizedItems = items.map((item) => ({
            id: String(item.id || item.productId || '').trim(),
            title: String(item.title || 'Producto'),
            quantity: Math.max(1, Math.floor(Number(item.quantity)) || 1),
            image: item.image || '',
            variantColor: item.variantColor || '',
            variantSize: item.variantSize || ''
        }));

        for (const it of normalizedItems) {
            if (!it.id) {
                return res.status(400).json({
                    error: 'Cada producto del carrito debe incluir su id de Firestore para validar disponibilidad.'
                });
            }
            // Trust boundary: rechazar, no clampear en silencio — es plata.
            // El cliente ya clampea a MAX_QTY_PER_LINE (lib/cart/reducer.js),
            // esto es la validación real contra un request forjado.
            if (it.quantity > MAX_QTY_PER_LINE) {
                return res.status(400).json({
                    error: `Cantidad máxima por producto: ${MAX_QTY_PER_LINE} (${it.title})`
                });
            }
        }

        const db = adminDb();
        // Datos verificados contra Firestore para el mail al cliente (no confiamos en el body).
        const mailItems = [];

        try {
            await db.runTransaction(async (t) => {
                for (const [idx, item] of normalizedItems.entries()) {
                    const pref = db.collection('products').doc(item.id);
                    const snap = await t.get(pref);
                    if (!snap.exists) {
                        const err = new Error(`Producto no encontrado: ${item.title}`);
                        err.code = 'UNAVAILABLE';
                        throw err;
                    }
                    const data = snap.data();
                    if (data.active === false) {
                        const err = new Error(`Producto no disponible: ${item.title}`);
                        err.code = 'UNAVAILABLE';
                        throw err;
                    }
                    const serverPrice = Number(data.price);
                    if (!Number.isFinite(serverPrice) || serverPrice <= 0) {
                        const err = new Error(`Precio inválido en catálogo: ${item.title}`);
                        err.code = 'UNAVAILABLE';
                        throw err;
                    }
                    item.price = serverPrice;
                    // El flag de la promo viene del doc de Firestore releído acá, nunca del body
                    // del cliente — de lo contrario alcanzaría con forjar el request para llevarse
                    // ítems gratis.
                    item.promo2x1 = data.promo2x1 === true;
                    if (!isAvailable(data, item.variantSize)) {
                        const err = new Error(`Producto no disponible: ${item.title}`);
                        err.code = 'UNAVAILABLE';
                        throw err;
                    }
                    // variantColor/variantSize no se validan contra el producto al crear la
                    // orden: al mail del cliente solo entran si coinciden con una variante real.
                    const same = (a, b) => String(a || '').trim().toUpperCase() === String(b || '').trim().toUpperCase();
                    // Solo es para el mail: un doc malformado no puede impedir la compra.
                    const colorOk = item.variantColor && Array.isArray(data.variants) && data.variants.some((v) => same(v?.color, item.variantColor));
                    const sizeOk = item.variantSize && Array.isArray(data.sizes) && data.sizes.some((s) => same(s?.size, item.variantSize));
                    mailItems[idx] = {
                        title: data.title || data.name || 'Producto',
                        quantity: item.quantity,
                        variantColor: colorOk ? item.variantColor : '',
                        variantSize: sizeOk ? item.variantSize : ''
                    };
                }
            });
        } catch (e) {
            if (e.code === 'UNAVAILABLE') {
                return res.status(400).json({ error: e.message });
            }
            throw e;
        }

        const productsTotal = normalizedItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
        const subtotal = productsTotal + shippingCost;

        // 2x1 primero: el 10% de transferencia corre sobre lo que queda.
        // El flag viene del doc de Firestore releído arriba, no del cliente.
        const { descuento: promoDiscount, unidadesGratis } = computePromo2x1(normalizedItems);
        const subtotalConPromo = subtotal - promoDiscount;

        const discounts = [];
        if (promoDiscount > 0) {
            discounts.push({
                source: 'promo2x1',
                amount: promoDiscount,
                detail: `2x1 — ${unidadesGratis} ${unidadesGratis === 1 ? 'unidad gratis' : 'unidades gratis'}`,
            });
        }

        // Default: descuento por transferencia (−10% sobre el subtotal ya con 2x1).
        let coupon = null;
        let discountSource = 'transfer';
        let discountPercent = Math.round(TRANSFER_DISCOUNT_RATE * 100);
        let transferDiscount = Math.round(subtotalConPromo * TRANSFER_DISCOUNT_RATE);

        // Cupón válido REEMPLAZA al −10%, pero NO acumula con el 2x1.
        const couponCode = normalizeCouponCode(body.couponCode);
        // El cupón no acumula con la 2x1: si la promo descontó algo, se ignora en
        // silencio (ni lectura del cupón ni usedCount) — mismo criterio que
        // lib/checkout.js#computeCheckoutTotals (couponAplicable = coupon && promoDiscount === 0).
        // Se gatea por el descuento REAL, no por el flag: un único item en promo
        // con quantity 1 no forma par y el cupón tiene que seguir aplicando, o el
        // cliente ve un precio y paga otro.
        if (couponCode && promoDiscount === 0) {
            const couponSnap = await db.collection('coupons').doc(couponCode).get();
            const couponData = couponSnap.exists ? couponSnap.data() : null;
            if (isCouponValid(couponData).valid) {
                coupon = couponData.code || couponCode;
                discountSource = 'coupon';
                discountPercent = Number(couponData.percent);
                transferDiscount = computeCouponDiscount(productsTotal, discountPercent);
            }
        }

        discounts.push({
            source: discountSource,
            amount: transferDiscount,
            percent: discountPercent,
        });

        if (promoDiscount > 0) discountSource = 'promo2x1';
        const discountAmount = promoDiscount + transferDiscount;
        const total = subtotal - discountAmount;

        const orderId = generateOrderId();
        const orderRef = db.collection('orders').doc(orderId);

        try {
            await orderRef.set({
                orderId,
                status: 'pending_transfer',
                paymentMethod: 'transfer',
                createdAt: FieldValue.serverTimestamp(),
                customer: {
                    name: String(customer.name).trim(),
                    phone: String(customer.phone).trim(),
                    email: customerEmail,
                    dni
                },
                shipping,
                items: normalizedItems,
                subtotal,
                coupon,
                discountSource,
                discountPercent,
                discountAmount,
                discounts,
                total,
                paymentId: null,
                paidAt: null,
                inventoryAdjusted: false,
                updatedAt: FieldValue.serverTimestamp()
            });
        } catch (firestoreError) {
            return res.status(500).json({
                error: 'No se pudo crear la orden en Firestore',
                details: firestoreError.message
            });
        }

        // ponytail: best-effort. Bajo alta concurrencia dos órdenes podrían pasar el
        // límite por 1; para un cupón de descuento es tolerable. Estricto = transacción.
        if (discountSource === 'coupon' && couponCode) {
            try {
                await db.collection('coupons').doc(couponCode).update({ usedCount: FieldValue.increment(1) });
            } catch (e) {
                console.warn('[create-transfer-order] No se pudo incrementar usedCount del cupón:', e.message);
            }
        }

        // Mails con await (en Vercel una promesa suelta se congela al responder). Nunca lanzan.
        await sendTransferEmails({
            orderId,
            customerName: String(customer.name).trim(),
            email: customerEmail,
            phone: String(customer.phone).trim(),
            total,
            items: mailItems,
            adminItems: normalizedItems,
            shipping,
            shippingLabel: SHIPPING_CONFIG[shipping.type].label
        }, (key) => new Resend(key));

        return res.status(200).json({
            orderId,
            total,
            subtotal,
            discountAmount,
            discountPercent,
            discountSource,
            coupon,
            promoDiscount,
            promoUnidadesGratis: unidadesGratis
        });
    } catch (error) {
        if (error.message?.includes('Invalid PEM formatted message')) {
            return res.status(500).json({
                error: 'Error de credenciales de Firebase (PEM inválido)',
                details: 'Revisá FIREBASE_PRIVATE_KEY en Vercel: debe incluir BEGIN/END PRIVATE KEY y saltos de línea válidos.'
            });
        }
        if (error.message?.includes('UNAUTHENTICATED')) {
            return res.status(500).json({
                error: 'Firebase no autenticó la service account',
                details: 'Verificá en Vercel que FIREBASE_PROJECT_ID y FIREBASE_CLIENT_EMAIL coincidan con la misma service account que FIREBASE_PRIVATE_KEY.'
            });
        }
        return res.status(500).json({ error: 'Error interno', details: error.message });
    }
}
