"use client";

import { useEffect } from "react";
import { firePurchaseFromSnapshot } from "@/lib/analytics";

/** Sin markup: dispara el `purchase` de GA4 en /success (ver lib/analytics). */
export default function TrackPurchase({ orderId }: { orderId?: string }) {
    useEffect(() => {
        if (orderId) firePurchaseFromSnapshot(orderId, window.location.search);
    }, [orderId]);
    return null;
}
