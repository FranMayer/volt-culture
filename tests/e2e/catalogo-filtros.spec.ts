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
