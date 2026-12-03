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
    await expect(page).toHaveURL(/\/catalogo\/f1\?cat=remeras/);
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

// ── Páginas de estética /catalogo/<line> ────────────────────────────────────
const lines = (page: import("@playwright/test").Page) =>
    page.getByRole("navigation", { name: "Filtros del catálogo" }).getByRole("list", { name: "Estética" });

test("estética: click navega a /catalogo/f1, muestra solo F1, combina con prenda y Todas conserva cat", async ({ page }) => {
    await page.goto("/catalogo");
    await expect(page.locator(".loader-overlay")).toBeHidden();
    const all = await page.locator(".product-card").count();
    await lines(page).getByRole("link", { name: /^F1/ }).click();
    await expect(page).toHaveURL(/\/catalogo\/f1$/);
    await expect(page.locator("h1")).toHaveText("Remeras y buzos de F1");
    const f1 = await page.locator(".product-card").count();
    expect(f1).toBeGreaterThan(0);
    expect(f1).toBeLessThan(all);

    const bar = page.getByRole("navigation", { name: "Filtros del catálogo" });
    await bar.getByRole("list", { name: "Prenda" }).getByRole("link", { name: /^Remeras/ }).click();
    await expect(page).toHaveURL(/\/catalogo\/f1\?cat=remeras/);
    expect(await page.locator(".product-card").count()).toBeLessThanOrEqual(f1);

    await lines(page).getByRole("link", { name: /^Todas/ }).click();
    await expect(page).toHaveURL(/\/catalogo\?cat=remeras$/);

    await page.goBack();
    await expect(page).toHaveURL(/\/catalogo\/f1\?cat=remeras/);
});

test("estética: ?line=f1 viejo redirige a /catalogo/f1 conservando cat y product", async ({ page }) => {
    await page.goto("/catalogo?line=f1&cat=remeras");
    await expect(page).toHaveURL(/\/catalogo\/f1\?(.*&)?cat=remeras/);
    await page.goto("/catalogo?line=jdm&product=abc");
    await expect(page).toHaveURL(/\/catalogo\/jdm\?(.*&)?product=abc/);
});

test("estética: línea desconocida es 404", async ({ page }) => {
    const res = await page.goto("/catalogo/xyz");
    expect(res?.status()).toBe(404);
});

// Cada página de línea muestra SOLO sus productos: los sets de hrefs son
// disjuntos entre sí y su unión es el catálogo completo (/catalogo).
test("estética: las 4 páginas son disjuntas y su unión es /catalogo; ?product= de otra línea abre el quick-view", async ({ page }) => {
    const hrefs = async (path: string) => {
        await page.goto(path);
        await expect(page.locator(".loader-overlay")).toBeHidden();
        await expect(page.locator(".product-card").first()).toBeVisible();
        return page.locator(".product-card a[href^='/producto/']").evaluateAll((as) => [...new Set(as.map((a) => a.getAttribute("href")!))]);
    };
    const all = await hrefs("/catalogo");
    const sets: Record<string, string[]> = {};
    for (const l of ["f1", "tc", "jdm", "gt"]) sets[l] = await hrefs(`/catalogo/${l}`);
    const union = Object.values(sets).flat();
    expect(new Set(union).size).toBe(union.length); // disjuntos
    expect([...union].sort()).toEqual([...all].sort());

    // product de otra línea (TC) en la página de F1: abre el quick-view igual
    const tcId = await (async () => {
        await page.goto("/catalogo/tc");
        return page.locator(".product-card").first().getAttribute("data-id");
    })();
    await page.goto(`/catalogo/f1?product=${tcId}`);
    await expect(page.locator(".product-quickview__dialog")).toBeVisible();
});

test("estética: mayúsculas sirven la página con canonical en minúscula; ?line= en mayúscula redirige", async ({ page }) => {
    const res = await page.goto("/catalogo/F1");
    expect(res?.status()).toBe(200);
    await expect(page.locator("h1")).toHaveText("Remeras y buzos de F1");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/catalogo\/f1$/);
    await page.goto("/catalogo?line=JDM&cat=buzos");
    await expect(page).toHaveURL(/\/catalogo\/jdm\?(.*&)?cat=buzos/);
});
