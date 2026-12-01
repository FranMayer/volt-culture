# Filtro del catálogo: de sidebar a barra horizontal

**Fecha:** 2026-12-01 · **Tamaño:** cambio chico · **Estado:** pendiente de aprobación

## Por qué

El sidebar actual (tarjeta de 280px, 11 opciones apiladas en dos grupos Estética × Prenda) es
difícil de leer y le roba ancho a los productos. Objetivo de Franco: que lo entienda cualquiera
sin pensar ("tan fácil para la persona más idiota").

## Qué se ve

```
 TODO   REMERAS   BUZOS   PANTALONES   GORRAS·pronto   SHORTS·pronto
 ─────
 Estética:  [Todas] [TC] [F1] [JDM] [GT]
┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐
│ prod │ │ prod │ │ prod │ │ prod │   ← la grilla ocupa todo el ancho
```

- **Fila 1 — Prenda (principal):** Teko uppercase, grande. Activa = texto blanco + subrayado rojo
  `#c1121f` recto (corners sharp). Inactivas en gris de label.
- **Fila 2 — Estética (secundaria):** DM Mono chica, label "Estética:" en gris, chips con borde
  fino. Activo = chip invertido. Visualmente subordinada: se puede ignorar.
- **PRONTO:** la opción sigue visible y clickeable pero apagada, con "PRONTO" chico al lado; al
  elegirla se ve el mensaje "Próximamente" que ya existe. Sigue siendo automático por conteo
  (0 productos → PRONTO), sin hardcodear.
- **Mobile:** las dos filas scrollean horizontal con el dedo (`overflow-x: auto`, sin scrollbar
  visible). Se elimina el botón "Filtros" desplegable: nada escondido.

## Qué no cambia

- URLs (`/catalogo?line=f1&cat=remeras`), `catalogHref`, `matchFilterFromQuery`, conteos de
  `CatalogView`, links reales `<a>` con `aria-current` y click manejado por el router.
- Listas de opciones: `PRODUCTION_LINES` / `ALL_CATEGORIES` en `lib/catalog-helpers.js`.

## Enfoques considerados

- **A — Prenda principal + estética secundaria (elegido por Franco):** responde a cómo busca la
  gente ("quiero una remera") y conserva la estética como identidad de marca.
- **B — Una sola fila solo prendas:** más simple, pero pierde la vista "todo lo de F1".
- **Mezclar todo en una fila:** descartado, repite la confusión actual.

## Calls míos (corregibles)

- La barra **no es sticky** (YAGNI; agregar si al scrollear se extraña).
- `.bigbox` pasa a una columna; el componente se renombra a `CatalogFilterBar`.
- El CSS viejo del sidebar (`.category-list`, `.line-group`, `.cat-item`, `.category-toggle`,
  `.category-sidebar-soon` en `style.css` y `mediaquery.css`) **se borra**, no se apila encima.
  La regla "no reescribir CSS" era de la migración, ya cerrada.
- `<nav aria-label="Filtros del catálogo">` y `aria-label` en cada fila para lectores de pantalla.

## Verificación

- `npx next build` verde (sin `next dev` vivo).
- Screenshot desktop + mobile (375px) del catálogo con la barra, incluyendo una opción activa y
  una PRONTO.
- `npm run test:e2e` verde (no hay tests que dependan del sidebar).
