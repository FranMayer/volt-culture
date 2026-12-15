# Autoplay de destacados + título de pestaña

Aprobado por Franco el 2026-12-15.

**Por qué:** llamar la atención y traer de vuelta al visitante que se fue a otra pestaña.

**Enfoques:** se eligió extender el scroll nativo que ya usan las flechas. Descartados: librería de carrusel (peso extra) y marquesina continua (se pelea con flechas y swipe).

## 1. Autoplay (`components/home/FeaturedCarousel.tsx`)

- Cada 4 s avanza una card con `step()`/`behavior()` existentes; si está al final, vuelve a `left: 0`.
- No avanza en un tick si: la pestaña está oculta, el carrusel está fuera del viewport, no hay overflow, hay un dedo apoyado, hay foco adentro, o hay hover (solo en dispositivos `(hover: hover)`, porque en touch el hover queda pegado).
- Se detiene definitivamente (hasta recargar) si el usuario usa una flecha (mouse o teclado), desliza la grilla con el dedo, o la scrollea en horizontal con la rueda/trackpad. Un scroll vertical de la página que arranca sobre el carrusel NO lo detiene.
- Con `prefers-reduced-motion` no arranca (`lib/motion/prefersReducedMotion.ts`).
- Cleanup completo de timer y listeners.

## 2. Título (`components/layout/TabTitle.tsx`, montado en `SiteChrome`)

- Solo al pasar a oculta (`visibilitychange`): guarda el título y alterna cada 2 s, empezando ya por el primero:
  - con carrito: `(N) Te quedó algo en el carrito` / `Volvé a boxes 🏁` (N = `cartCount`)
  - vacío: `Volvé a boxes 🏁` / `VOLT Culture`
- Al volver, o al desmontar, restaura el original. Si Next cambió el título mientras estaba oculta, ese pasa a ser el original.
- Una página abierta directamente en segundo plano conserva su título (no hubo `visibilitychange`).
- El admin queda afuera porque `SiteChrome` no monta el chrome ahí.

## No objetivos

Recuperar carritos en mobile (mail), configuración desde el admin, dependencias o CSS nuevos.

## Verificación

E2E Playwright de solo lectura para ambos features, unit tests, `next build` y review contra este documento.
