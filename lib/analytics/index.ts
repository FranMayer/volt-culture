/**
 * GA4 ecommerce. Nunca lanza: analytics no puede romper una compra.
 * El snippet de init vive en app/layout.tsx (corre antes de cualquier efecto).
 */
import { toGaItems, gaItemsValue, allocateNetPrices } from "./items.js";
import type { CartItem } from "@/lib/types";

export { toGaItems, gaItemsValue };

const SNAPSHOT_KEY = "volt_purchase_snapshot";

export function track(name: string, params: Record<string, unknown> = {}) {
    try {
        if (typeof window === "undefined") return;
        const g = (window as unknown as { gtag?: (...a: unknown[]) => void }).gtag;
        if (typeof g === "function") g("event", name, params);
    } catch {
        /* analytics nunca rompe el flujo */
    }
}

/** view_item / add_to_cart: price*qty de los items dados. */
export function trackItems(name: string, cartItems: Partial<CartItem>[]) {
    try {
        const items = toGaItems(cartItems);
        track(name, { currency: "ARS", value: gaItemsValue(items), items });
    } catch {
        /* analytics nunca rompe el flujo */
    }
}

interface OrderInput {
    orderId: string;
    total: number; // total cobrado, CON envío
    shippingCost: number;
    items: CartItem[];
    coupon?: string;
}

/** Params GA4 de una orden: value neto SIN envío (shipping va aparte), items netos. */
function orderParams(o: OrderInput) {
    const shipping = Number.isFinite(o.shippingCost) ? o.shippingCost : 0;
    const value = Math.max(0, o.total - shipping);
    return {
        transaction_id: o.orderId,
        currency: "ARS",
        value,
        shipping,
        ...(o.coupon ? { coupon: o.coupon } : {}),
        items: allocateNetPrices(toGaItems(o.items), value),
    };
}

/** Transferencia: el pedido aún no está pago, por eso no es `purchase`. */
export function trackTransferOrder(o: OrderInput) {
    try {
        track("transfer_order", orderParams(o));
    } catch {
        /* nunca romper una orden ya creada */
    }
}

export function saveSnapshot(o: OrderInput) {
    try {
        localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(orderParams(o)));
    } catch {
        /* ignore */
    }
}

/** En /success: dispara purchase solo si el snapshot coincide con la orden y el pago está aprobado. */
export function firePurchaseFromSnapshot(orderId: string, search: string) {
    try {
        const q = new URLSearchParams(search);
        // Solo aprobado: sin status no hay evidencia de pago, no se dispara.
        if ((q.get("status") ?? q.get("collection_status")) !== "approved") return;
        const raw = localStorage.getItem(SNAPSHOT_KEY);
        if (!raw) return;
        const snap = JSON.parse(raw);
        if (!snap || snap.transaction_id !== orderId) return;
        localStorage.removeItem(SNAPSHOT_KEY); // borrar antes de disparar: recargar no duplica
        track("purchase", snap);
    } catch {
        /* ignore */
    }
}
