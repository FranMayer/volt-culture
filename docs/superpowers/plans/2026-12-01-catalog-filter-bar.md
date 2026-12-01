# Catalog Filter Bar Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.
> En este repo: implementer (Sonnet) implementa, reviewer (Opus) valida, orquestador verifica (CLAUDE.md).

**Goal:** Reemplazar el sidebar de filtros del catálogo por una barra horizontal de dos filas (Prenda principal, Estética secundaria) sobre una grilla a ancho completo.

**Architecture:** Nuevo client component `CatalogFilterBar` con la misma interfaz de datos que `CategorySidebar` (menos open/toggle), montado en `CatalogView` entre el header y la grilla. La URL sigue siendo la fuente de verdad del filtro; `catalog-helpers` no se toca. CSS nuevo reemplaza al del sidebar.

**Tech Stack:** Next.js App Router + TS, CSS plano en `app/styles/`, Playwright E2E.

**Spec:** `docs/superpowers/specs/2026-12-01-catalog-filter-bar-design.md`

## Global Constraints

- Paleta `#000`/`#FFF`/`#c1121f` + grises de label `#444–#888`; corners sharp (sin `border-radius`).
- Prenda en Teko 700 uppercase; Estética en DM Mono (variables de fuente existentes en `theme.css`).
- Activa en Prenda = subrayado rojo `#c1121f` recto. Activo en Estética = chip invertido.
- PRONTO: visible, apagada, **clickeable**; automática por conteo 0 (nunca hardcodeada).
- Mobile: filas con `overflow-x: auto`, scrollbar oculta, **sin botón "Filtros"**.
- No sticky. URLs `/catalogo?line=..&cat=..` sin cambios.
- `npx next build` solo sin `next dev` vivo (si no, chunks 404).

## Review Focus

1. **PRONTO no clickeable** — el CSS viejo tenía `.category-sidebar-soon { pointer-events: none }`; la opción PRONTO debe navegar y mostrar "Próximamente". Test en Task 1.
2. **Flash de PRONTO mientras carga** — con `counts === null` ninguna opción muestra PRONTO. Test en Task 1.
3. **Mobile 375px** — la fila de Prenda no salta de línea ni desborda la página (scroll horizontal dentro de la fila, no del body). Test en Task 1.
4. **Ornamento `.bigbox::after`** tapando la barra/grilla — la barra no debe quedar cubierta (convención `expectNotCovered`). Test en Task 1.
5. **Foco por teclado** — Tab recorre los links con foco visible (outline rojo o subrayado); verificación manual del reviewer.

---

### Task 1: Barra horizontal de filtros

**Files:**
- Create: `components/catalog/CatalogFilterBar.tsx`
- Delete: `components/catalog/CategorySidebar.tsx`
- Modify: `components/catalog/CatalogView.tsx` (import, quitar `sidebarOpen`, montar la barra **antes** de `.bigbox`, mover el tipo `FilterState`)
- Modify: `app/styles/style.css` (borrar reglas `.category-list*`, `.category-sidebar-soon`, `.category-toggle*`, `.line-nav`, `.line-group*`, `.cat-list`, `.cat-item*`; `.bigbox` a una columna; agregar estilos `.filter-bar*`; conservar/reubicar `.category-soon-badge` como `.filter-bar__soon`)
- Modify: `app/styles/mediaquery.css` (borrar reglas `.category-list*`; agregar las de mobile de `.filter-bar`)
- Test: `tests/e2e/catalogo-filtros.spec.ts`

**Interfaces:**
- Produces:
  - `export type FilterState = { line: string; category: string }` (exportado desde `CatalogFilterBar.tsx`)
  - `export default function CatalogFilterBar(props: { filterState: FilterState; onSelect: (next: FilterState) => void; counts: { line: Record<string, number>; category: Record<string, number> } | null }): JSX.Element`
- Markup contract (lo usan los tests):
  - `<nav className="filter-bar" aria-label="Filtros del catálogo">`
  - Fila prenda: `<ul className="filter-bar__row filter-bar__row--prenda" aria-label="Prenda">`, opciones: "Todo" + `ALL_CATEGORIES`.
  - Fila estética: `<div className="filter-bar__row filter-bar__row--estetica">` con label visible "Estética:" y `<ul aria-label="Estética">`, opciones: "Todas" + `PRODUCTION_LINES` (label = `l.label`, `title` = `l.blurb`).
  - Cada opción: `<a href={catalogHref(...)} aria-current={active ? "page" : undefined}>` con el mismo onClick que hoy (modificadores → nativo; si no, `preventDefault` + `onSelect`). PRONTO: clase `is-soon` + `<span className="filter-bar__soon">PRONTO</span>`.
- Consumes: `PRODUCTION_LINES`, `ALL_CATEGORIES`, `catalogHref` de `lib/catalog-helpers.js` (sin cambios).

- [ ] **Step 1: Escribir el E2E que falla** — `tests/e2e/catalogo-filtros.spec.ts`, mismo estilo que `producto.spec.ts`, usando `expectNotCovered` de `helpers.ts`:

```ts
test("barra de filtros: prenda filtra por URL", async ({ page }) => {
  await page.goto("/catalogo");
  const bar = page.getByRole("navigation", { name: "Filtros del catálogo" });
  await expect(bar).toBeVisible();
  await expectNotCovered(page, bar.getByRole("link", { name: /^Todo$/ }));
  await bar.getByRole("list", { name: "Prenda" }).getByRole("link", { name: /^Remeras/ }).click();
  await expect(page).toHaveURL(/cat=remeras/);
  await expect(bar.getByRole("link", { name: /^Remeras/ })).toHaveAttribute("aria-current", "page");
});

test("barra de filtros: estética combina con prenda", async ({ page }) => {
  await page.goto("/catalogo?cat=remeras");
  const bar = page.getByRole("navigation", { name: "Filtros del catálogo" });
  await bar.getByRole("list", { name: "Estética" }).getByRole("link", { name: /^F1/ }).click();
  await expect(page).toHaveURL(/line=f1/);
  await expect(page).toHaveURL(/cat=remeras/);
});

test("PRONTO es clickeable y muestra Próximamente", async ({ page }) => {
  await page.goto("/catalogo");
  const soon = page.locator(".filter-bar a.is-soon").first();
  await expect(soon).toBeVisible();          // espera fin de carga
  await soon.click();
  await expect(page.getByText("Próximamente")).toBeVisible();
});

test("mobile 375px: sin botón Filtros, la fila scrollea sin desbordar la página", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/catalogo");
  await expect(page.getByRole("button", { name: /Filtros/ })).toHaveCount(0);
  const row = page.locator(".filter-bar__row--prenda");
  const box = await row.boundingBox();
  expect(box!.height).toBeLessThan(70);       // una sola línea
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(overflow).toBe(false);
});
```

  Sin flash de PRONTO durante la carga: en el componente, `soon = !!counts && !counts[...]` (igual que hoy) — el reviewer lo verifica en el código; no se testea por timing.

- [ ] **Step 2: Correr y verificar que falla**
  Run: `npx playwright test tests/e2e/catalogo-filtros.spec.ts`
  Expected: FAIL — no existe `navigation "Filtros del catálogo"`.

- [ ] **Step 3: Implementar `CatalogFilterBar`, montarlo en `CatalogView`, borrar `CategorySidebar.tsx` y reemplazar el CSS** según el contrato de arriba y las Global Constraints. Detalles fijos:
  - Barra dentro del mismo ancho máximo que `.bigbox` (1600px, padding lateral 2rem desktop / 1rem mobile), separada de la grilla por una línea de 1px gris.
  - Prenda: Teko, ~1.4rem desktop / 1.15rem mobile, gap ~2rem; inactivas gris `#888`, hover/activa `#fff`; activa con `border-bottom: 3px solid #c1121f`.
  - Estética: DM Mono ~0.75rem uppercase, label "Estética:" `#666`; chips `border: 1px solid #444`, activo fondo `#fff` texto `#000`.
  - `.is-soon`: `opacity: .45`; el `PRONTO` en rojo, ~9px, letter-spacing 1px. Sin `pointer-events: none`.
  - Filas: `display:flex; flex-wrap:nowrap; overflow-x:auto; scrollbar-width:none` (+ `::-webkit-scrollbar{display:none}`), `white-space: nowrap`.
  - `:focus-visible` en los links: `outline: 2px solid #c1121f; outline-offset: 2px`.
  - Barra con `position: relative; z-index: 1` para quedar sobre `.bigbox::after`.

- [ ] **Step 4: Verificar**
  - `npx playwright test tests/e2e/catalogo-filtros.spec.ts` → 4 passed.
  - `npm run test:e2e` → todo verde (no regresiones en carrito/producto/checkout).
  - `node tests/catalog-helpers.test.mjs` → OK.
  - `grep -rn "category-list\|CategorySidebar\|category-toggle" app components` → sin resultados.
  - Confirmar que no hay `next dev` vivo, luego `npx next build` → verde.
  - Screenshots (Playwright) desktop 1440px y mobile 375px de `/catalogo` y `/catalogo?cat=gorras`, guardados en el scratchpad, rutas en el reporte.

- [ ] **Step 5: NO commitear** — el orquestador revisa y Franco decide el commit/push.
