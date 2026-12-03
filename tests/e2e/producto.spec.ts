// tests/e2e/producto.spec.ts — home, catálogo y página de producto.
// Solo lectura: getAll()/getById() contra Firestore, sin escrituras.
import { test, expect } from "@playwright/test";
import { disableLightsOut, expectNotCovered, firstProductPath, waitForCatalogHydrated } from "./helpers";

test("home carga con navbar visible y sin errores de consola", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    await disableLightsOut(page);
    await page.goto("/");

    await expect(page.locator("nav#mainHeader")).toBeVisible();
    expect(consoleErrors, `errores de consola en home: ${consoleErrors.join(" | ")}`).toEqual([]);
});

test("catálogo renderiza al menos un product-card", async ({ page }) => {
    await page.goto("/catalogo");
    await expect(page.locator(".product-card").first()).toBeVisible();
    expect(await page.locator(".product-card").count()).toBeGreaterThan(0);
});

test("página de producto: título, precio, imagen y controles no tapados", async ({ page }) => {
    await page.goto("/catalogo");
    const path = await firstProductPath(page);

    await page.goto(path);

    const h1 = page.locator("h1.pp-title");
    await expect(h1).toBeVisible();
    await expect(h1).not.toHaveText("");

    const price = page.locator(".pp-price");
    await expect(price).toBeVisible();
    await expect(price).toContainText("$");

    // Imagen principal cargada de verdad, no el fallback roto (naturalWidth 0
    // = la carga falló, aunque el <img> siga "visible" para Playwright).
    const mainImage = page.locator(".pp-img > img").first();
    await expect(mainImage).toBeVisible();
    await expect
        .poll(() => mainImage.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);

    const buyButton = page.locator(".product-buttons .add-to-cart");
    await expect(buyButton).toBeVisible();

    // Regresión de F10: el bug hacía que toda esta sección quedara detrás de
    // la grilla de fondo (`body::before`) — visible para el CSS, invisible
    // para un usuario real.
    await expectNotCovered(page, h1, "título del producto (h1.pp-title)");
    await expectNotCovered(page, price, "precio (.pp-price)");
    await expectNotCovered(page, buyButton, "botón de compra (.add-to-cart)");

    const personalize = page.locator("a.product-personalize-link");
    await expect(personalize).toHaveAttribute("href", "/personalizacion");
    await expectNotCovered(page, personalize, "link a /personalizacion");
});

test("catálogo: el título es un link real a /producto/ y el click simple abre el quick-view", async ({ page }) => {
    await page.goto("/catalogo");
    const link = page.locator(".product-card .product-title a").first();
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute("href", /^\/producto\//);
    await waitForCatalogHydrated(page);

    await link.click();
    await expect(page).toHaveURL(/\/catalogo/); // no navegó
    await expect(page.locator(".product-quickview__dialog")).toBeVisible();

    const personalize = page.locator(".product-quickview__dialog a.product-personalize-link");
    await expect(personalize).toHaveAttribute("href", "/personalizacion");
    await expectNotCovered(page, personalize, "link a /personalizacion (quick-view)");
});

test("catálogo: ctrl-click en el título no abre el quick-view", async ({ page }) => {
    await page.goto("/catalogo");
    await waitForCatalogHydrated(page);
    const link = page.locator(".product-card .product-title a").first();
    // ctrl-click abre pestaña nueva (navegación nativa); la página actual no debe abrir el modal.
    await link.click({ modifiers: ["Control"] });
    await expect(page.locator(".product-quickview__dialog")).toHaveCount(0);
    await expect(page).toHaveURL(/\/catalogo$/);
});

test("catálogo: ?product=<id> abre el quick-view", async ({ page }) => {
    await page.goto("/catalogo");
    const id = await page.locator(".product-card").first().getAttribute("data-id");
    await page.goto(`/catalogo?product=${id}`);
    await expect(page.locator(".product-quickview__dialog")).toBeVisible();
});

test("catálogo: ?line=f1 muestra menos cards que el catálogo completo", async ({ page }) => {
    await page.goto("/catalogo");
    await expect(page.locator(".product-card").first()).toBeVisible();
    const all = await page.locator(".product-card").count();
    await page.goto("/catalogo?line=f1");
    // En prod primero se sirve el fallback sin filtrar: esperar al filtro real.
    await expect(page.locator(".product-card")).not.toHaveCount(all);
    const f1 = await page.locator(".product-card").count();
    expect(f1).toBeGreaterThan(0);
    expect(f1).toBeLessThan(all);
});

test("home: una card destacada navega a /producto/", async ({ page }) => {
    await disableLightsOut(page);
    await page.goto("/");
    const card = page.locator(".home-featured-card__link").first();
    await expect(card).toHaveAttribute("href", /^\/producto\//);
    await card.scrollIntoViewIfNeeded();
    await card.click();
    await expect(page).toHaveURL(/\/producto\//);
});
