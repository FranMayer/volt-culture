"use client";

import { useEffect } from "react";
import { cartCount, useCartStore } from "@/lib/cart/store";

/**
 * Con la pestaña oculta alterna el título cada 2 s para traer de vuelta al
 * visitante; al volver (o al desmontar) restaura el original. Lee el carrito
 * solo al ocultarse, sin suscribirse. Una página abierta directamente en
 * segundo plano no dispara visibilitychange, así que conserva su título.
 */
export default function TabTitle() {
  useEffect(() => {
    let original = "";
    let last = ""; // último título que escribimos nosotros
    let timer: number | undefined;
    const stop = () => {
      window.clearInterval(timer);
      timer = undefined;
    };
    const restore = () => {
      if (timer === undefined) return;
      stop();
      // Si Next cambió el título mientras estaba oculta, ese es el original.
      if (document.title !== last) original = document.title;
      document.title = original;
    };
    const onVisibility = () => {
      if (!document.hidden) return restore();
      if (timer !== undefined) return;
      original = document.title;
      const n = cartCount(useCartStore.getState().items);
      const titles = n > 0 ? [`(${n}) Te quedó algo en el carrito`, "Volvé a boxes 🏁"] : ["Volvé a boxes 🏁", "VOLT Culture"];
      let i = 0;
      document.title = last = titles[i];
      timer = window.setInterval(() => {
        if (document.title !== last) original = document.title;
        i = (i + 1) % 2;
        document.title = last = titles[i];
      }, 2000);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      restore();
    };
  }, []);

  return null;
}
