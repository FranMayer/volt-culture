// tests/e2e/catalogo-filtros.spec.ts — barra horizontal de filtros del catálogo.
// Solo lectura: getAll() contra Firestore, sin escrituras.
import { test, expect } from "@playwright/test";
import { expectNotCovered } from "./helpers";

test("barra de filtros: prenda filtra por URL", async ({ page }) => {
    await page.goto("/catalogo");
    const bar = page.getByRole("navigation", { name: "Filtros del catálogo" });
    await expect(bar).toBeVisible();
    await expect(page.locator(".loader-overlay")).toBeHidden(); // el overlay de carga tapa todo
    await expectNotCovered(page, bar.getByRole("link", { name: /^Todo$/ }), "link Todo");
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
    await expect(page.locator(".loader-overlay")).toBeHidden();
    const soon = page.locator(".filter-bar a.is-soon").first();
    test.skip((await soon.count()) === 0, "no hay opciones PRONTO (catálogo completo)");
    await soon.click();
    await expect(page.getByText("Próximamente")).toBeVisible();
});

test("mobile 375px: sin botón Filtros, la barra no desborda, la fila scrollea y el activo se ve", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/catalogo");
    await expect(page.getByRole("button", { name: /Filtros/ })).toHaveCount(0);
    const bar = page.locator(".filter-bar");
    expect((await bar.boundingBox())!.width).toBeLessThanOrEqual(375);
    const row = page.locator(".filter-bar__row--prenda");
    expect((await row.boundingBox())!.height).toBeLessThan(70); // una sola línea
    expect(await row.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);

    await page.goto("/catalogo?cat=gorras");
    const active = page.locator(".filter-bar__row--prenda a[aria-current]");
    await expect(page.locator(".loader-overlay")).toBeHidden(); // los badges PRONTO ensanchan la fila al cargar
    await expect(active).toBeVisible();
    await page.waitForTimeout(300);
    await expect
        .poll(async () => {
            const b = (await active.boundingBox())!;
            return b.x >= 0 && b.x + b.width <= 375;
        })
        .toBe(true);
});

test("mobile 375px: grilla de 2 columnas sin desborde horizontal", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/catalogo");
    await expect(page.locator(".loader-overlay")).toBeHidden();
    const cards = page.locator(".product-card");
    await expect(cards.nth(1)).toBeVisible();
    const a = (await cards.nth(0).boundingBox())!;
    const b = (await cards.nth(1).boundingBox())!;
    expect(Math.abs(a.y - b.y)).toBeLessThanOrEqual(2);
    expect(a.x).not.toBe(b.x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    for (let i = 0; i < (await cards.count()); i++) {
        const r = (await cards.nth(i).boundingBox())!;
        expect(r.x + r.width).toBeLessThanOrEqual(375);
    }
});

test("categoría vacía: 'Ver todo el catálogo' vuelve a /catalogo con productos", async ({ page }) => {
    await page.goto("/catalogo?cat=gorras");
    await expect(page.locator(".loader-overlay")).toBeHidden();
    // En prod se sirve primero el fallback sin filtrar: esperar al filtro real
    // (Gorras activo) antes de contar, o el skip se dispara en falso.
    await expect(page.locator(".filter-bar__row--prenda a[aria-current]")).toContainText(/Gorras/i);
    const cta = page.getByRole("link", { name: "Ver todo el catálogo" });
    test.skip((await cta.count()) === 0, "Gorras ya tiene productos");
    await cta.click();
    await expect(page).toHaveURL(/\/catalogo$/);
    await expect(page.locator(".product-card").first()).toBeVisible();
});
