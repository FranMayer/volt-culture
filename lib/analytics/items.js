/**
 * Conversión pura de items del carrito (CartItem) a items GA4.
 * .js (no .ts) para testearla con node plano (tests/analytics.test.mjs).
 * Sin datos personales: solo id, título, variante, precio y cantidad.
 */
export function toGaItems(items) {
    return (Array.isArray(items) ? items : []).map((it) => {
        const variant = [it.variantColor, it.variantSize].filter(Boolean).join(' / ');
        return {
            item_id: String(it.id ?? ''),
            item_name: String(it.title ?? it.name ?? ''),
            ...(variant ? { item_variant: variant } : {}),
            price: Number(it.price) || 0,
            quantity: Number(it.quantity) || 1,
        };
    });
}

/** Suma price*quantity de items ya en formato GA4. */
export function gaItemsValue(gaItems) {
    return gaItems.reduce((acc, i) => acc + i.price * i.quantity, 0);
}

/**
 * Reparte `value` (neto de descuentos, sin envío) entre los items en
 * PROPORCIÓN a su precio de lista, para que sum(price*quantity) == value
 * (salvo redondeo a centavos por unidad). GA4 calcula ingresos por producto
 * con price*quantity. Sin base válida (items vacíos, precios <= 0/inválidos)
 * o value no finito devuelve los items sin tocar: nunca divide por cero.
 */
export function allocateNetPrices(gaItems, value) {
    const list = gaItems.reduce((acc, i) => acc + i.price * i.quantity, 0);
    if (!Number.isFinite(value) || !(list > 0)) return gaItems;
    const ratio = Math.max(0, value) / list;
    return gaItems.map((i) => ({ ...i, price: Math.round(i.price * ratio * 100) / 100 }));
}
