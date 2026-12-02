// tests/e2e/analytics.spec.ts — embudo GA4 leyendo window.dataLayer.
// Cada entrada de dataLayer es un objeto `arguments` (gtag(...)): se aplana a
// arrays. El init desactiva el envío real (ga-disable) en local/Playwright,
// pero el dataLayer se llena igual. Los endpoints de órdenes se mockean con
// page.route: ningún request real a /api/*.
import { test, expect, type Page } from "@playwright/test";
import { firstProductPath } from "./helpers";

type Entry = unknown[];
const events = (page: Page, name: string) =>
    page.evaluate(
        (n) =>
            (window as unknown as { dataLayer: ArrayLike<unknown>[] }).dataLayer
                .map((e) => Array.from(e))
                .filter((e) => e[0] === "event" && e[1] === n),
        name
    ) as Promise<Entry[]>;

// Snapshot con la forma que guarda saveSnapshot: params GA4 ya listos (value neto sin envío).
const SNAPSHOT = {
    transaction_id: "VOLT-E2E1",
    currency: "ARS",
    value: 10000,
    shipping: 2500,
    items: [{ item_id: "e2e-1", item_name: "Producto E2E", price: 10000, quantity: 1 }],
};
const CART_ITEM = { id: "e2e-test-item", title: "Producto E2E", price: 10000, quantity: 1, image: "/images-brand/Isotipo color.png" };

/** Siembra snapshot y carrito (una sola vez: el initScript corre en cada navegación). */
async function seedSnapshot(page: Page) {
    await page.addInitScript(
        ([snap, cart]) => {
            if (localStorage.getItem("e2e_seeded")) return;
            localStorage.setItem("volt_purchase_snapshot", JSON.stringify(snap));
            localStorage.setItem("cart", JSON.stringify({ state: { items: [cart] }, version: 0 }));
            localStorage.setItem("e2e_seeded", "1");
        },
        [SNAPSHOT, CART_ITEM] as const
    );
}

/** Señal real de que /success hidrató y corrieron sus efectos: ClearCartOnSuccess vació el carrito sembrado. */
async function waitSuccessHydrated(page: Page) {
    await expect
        .poll(() =>
            page.evaluate(() => {
                const c = JSON.parse(localStorage.getItem("cart") || "null");
                return c?.state?.items?.length ?? 0;
            })
        )
        .toBe(0);
}

test("ga-disable activo fuera de producción / webdriver", async ({ page }) => {
    await page.goto("/catalogo");
    expect(await page.evaluate(() => (window as unknown as Record<string, unknown>)["ga-disable-G-V8T1VZYLVB"])).toBe(true);
});

test("view_item una vez; add_to_cart al agregar", async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on("console", (m) => m.type() === "error" && consoleErrors.push(m.text()));
    await page.goto("/catalogo");
    const path = await firstProductPath(page);
    await page.goto(path);
    await expect(page.locator("h1.pp-title")).toBeVisible();
    await expect.poll(async () => (await events(page, "view_item")).length).toBe(1); // espera la hidratación

    // Cambiar de color no re-dispara view_item.
    const swatches = page.locator(".color-swatches .color-swatch");
    if ((await swatches.count()) > 1) await swatches.nth(1).click();
    expect(await events(page, "view_item")).toHaveLength(1);
    const [, , params] = (await events(page, "view_item"))[0] as [string, string, { currency: string; items: unknown[] }];
    expect(params.currency).toBe("ARS");
    expect(params.items).toHaveLength(1);

    const size = page.locator(".size-buttons .size-btn:not(.is-disabled)").first();
    if (await size.count()) await size.click();
    await page.locator(".product-buttons .add-to-cart").click();
    await expect.poll(async () => (await events(page, "add_to_cart")).length).toBe(1);
    expect(consoleErrors, `errores de consola (¿hidratación?): ${consoleErrors.join(" | ")}`).toEqual([]);
});

test("begin_checkout una vez al abrir el checkout", async ({ page }) => {
    await page.addInitScript((c) => {
        localStorage.setItem("cart", JSON.stringify({ state: { items: [c] }, version: 0 }));
    }, CART_ITEM);
    await page.goto("/catalogo");
    await page.locator(".btn-cart").click();
    await page.locator("#checkout-btn").click();
    await expect(page.locator("#customerDataModal")).toBeVisible();
    await page.waitForTimeout(500); // deja correr el refresh de promoFlags (cambia estado)
    const ev = await events(page, "begin_checkout");
    expect(ev).toHaveLength(1);
    expect((ev[0][2] as { value: number }).value).toBe(10000);
});

test.describe("purchase en /success", () => {
    test("dispara con snapshot coincidente + approved y no se repite al recargar", async ({ page }) => {
        await seedSnapshot(page);
        await page.goto("/success?order=VOLT-E2E1&status=approved");
        await expect.poll(async () => (await events(page, "purchase")).length).toBe(1);
        const p = (await events(page, "purchase"))[0][2] as Record<string, unknown>;
        expect(p).toMatchObject({ transaction_id: "VOLT-E2E1", currency: "ARS", value: 10000, shipping: 2500 });
        await page.reload();
        await waitSuccessHydrated(page);
        expect(await events(page, "purchase")).toHaveLength(0);
    });

    for (const [name, qs] of [
        ["order distinto", "order=OTRA&status=approved"],
        ["status=rejected", "order=VOLT-E2E1&status=rejected"],
        ["sin status", "order=VOLT-E2E1"],
    ]) {
        test(`no dispara con ${name}`, async ({ page }) => {
            await seedSnapshot(page);
            await page.goto(`/success?${qs}`);
            await waitSuccessHydrated(page);
            expect(await events(page, "purchase")).toHaveLength(0);
        });
    }
});

// Escritura con ambos endpoints mockeados: NINGÚN request real a /api/*.
test.describe("checkout con endpoints mockeados", () => {
    const calls: string[] = [];

    async function setup(page: Page, mock: { path: string; body: object }) {
        calls.length = 0;
        const unexpected: string[] = [];
        // Red de seguridad registrada primero (menor prioridad): cualquier /api/ que no pase por el mock falla el test.
        await page.route("**/api/**", (route) => {
            unexpected.push(route.request().url());
            return route.abort();
        });
        await page.route(`**${mock.path}`, (route) => {
            calls.push(route.request().url());
            return route.fulfill({ json: mock.body });
        });
        await page.addInitScript((c) => {
            localStorage.setItem("cart", JSON.stringify({ state: { items: [c] }, version: 0 }));
        }, CART_ITEM);
        await page.goto("/catalogo");
        await page.locator(".btn-cart").click();
        return unexpected;
    }

    async function fillAndAdvance(page: Page) {
        const modal = page.locator("#customerDataModal");
        await expect(modal).toBeVisible();
        await modal.locator("#customerName").fill("Test E2E");
        await modal.locator("#customerDni").fill("30111222");
        await modal.locator("#customerPhone").fill("3511234567");
        await modal.locator("#customerEmail").fill("test@example.com");
        await modal.getByRole("button", { name: "Continuar" }).click();
        await modal.getByRole("button", { name: /Envío Córdoba/ }).click();
        await modal.getByRole("button", { name: "Continuar" }).click();
        return modal.locator("#customerDataConfirm");
    }

    test("MP: guarda el snapshot correcto y navega al init_point", async ({ page }) => {
        const unexpected = await setup(page, {
            path: "/api/create-preference",
            body: { init_point: "https://mp.test/checkout", orderId: "VOLT-E2E2", total: 12500, shippingCost: 2500 },
        });
        await page.route("https://mp.test/**", (route) => route.fulfill({ contentType: "text/html", body: "<html>mp</html>" }));
        await page.locator("#checkout-btn").click();
        await (await fillAndAdvance(page)).click();
        await page.waitForURL(/mp\.test\/checkout/);

        expect(calls).toHaveLength(1);
        expect(unexpected, `requests reales a /api/ sin mock: ${unexpected.join(", ")}`).toEqual([]);
        // Tras la navegación el origen cambió: se lee el snapshot volviendo al sitio.
        await page.goto("/catalogo");
        const snap = JSON.parse((await page.evaluate(() => localStorage.getItem("volt_purchase_snapshot"))) || "null");
        expect(snap).toMatchObject({ transaction_id: "VOLT-E2E2", currency: "ARS", value: 10000, shipping: 2500 });
        const sum = snap.items.reduce((a: number, i: { price: number; quantity: number }) => a + i.price * i.quantity, 0);
        expect(Math.abs(sum - snap.value)).toBeLessThan(0.05);
        expect(JSON.stringify(snap)).not.toMatch(/Test E2E|30111222|3511234567|example\.com/);
    });

    test("transferencia: transfer_order y el botón de WhatsApp abre la URL correcta", async ({ page, context }) => {
        const unexpected = await setup(page, {
            path: "/api/create-transfer-order",
            body: { orderId: "VOLT-E2E3", total: 11250, subtotal: 12500, discountAmount: 1250, coupon: null },
        });
        await context.route("https://wa.me/**", (route) => route.fulfill({ contentType: "text/html", body: "<html>wa</html>" }));
        await page.locator("#transfer-btn").click();
        await (await fillAndAdvance(page)).click();

        await expect.poll(async () => (await events(page, "transfer_order")).length).toBe(1);
        expect(await events(page, "purchase")).toHaveLength(0);
        const t = (await events(page, "transfer_order"))[0][2] as { transaction_id: string; value: number; shipping: number };
        expect(t.transaction_id).toBe("VOLT-E2E3");
        expect(t.shipping).toBeGreaterThan(0);
        expect(t.value).toBeCloseTo(11250 - t.shipping, 5);

        const popupPromise = context.waitForEvent("page");
        await page.locator(".volt-transfer-success__wa-btn").click();
        const popup = await popupPromise;
        await popup.waitForURL(/^https:\/\/wa\.me\//);
        expect(decodeURIComponent(popup.url())).toContain("VOLT-E2E3");

        expect(calls).toHaveLength(1);
        expect(unexpected, `requests reales a /api/ sin mock: ${unexpected.join(", ")}`).toEqual([]);
    });
});
