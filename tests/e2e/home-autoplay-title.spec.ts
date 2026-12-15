// tests/e2e/home-autoplay-title.spec.ts — autoplay del carrusel de destacados
// (components/home/FeaturedCarousel.tsx) y título de pestaña con la página
// oculta (components/layout/TabTitle.tsx). Solo lectura: sin Firestore ni MP.
// El autoplay corre cada 4 s, por eso los waits de ~5 s.
import { test, expect, type Page } from "@playwright/test";
import { disableLightsOut, seedCart } from "./helpers";

const GRID = "#homeFeaturedGrid";
const scrollLeft = (page: Page) => page.locator(GRID).evaluate((g) => g.scrollLeft);

async function gotoHome(page: Page) {
    await disableLightsOut(page);
    await page.goto("/");
    const grid = page.locator(GRID);
    await expect(grid.locator(".home-featured-card").first()).toBeVisible();
    // flecha habilitada = hidratado y efectos montados; sin esto los tests de "no avanza" pasarían en falso
    await expect(page.locator("#homeFeaturedNext")).toBeEnabled();
    await grid.scrollIntoViewIfNeeded();
    // sin overflow no hay nada que autoavanzar y el test no probaría nada
    expect(await grid.evaluate((g) => g.scrollWidth > g.clientWidth + 1)).toBe(true);
    // parar el mouse fuera del carrusel (hover pausa el autoplay)
    await page.mouse.move(0, 0);
}

/** Gesto táctil sintético sobre la grilla: (dx, dy) entre touchstart y touchend. */
async function swipe(page: Page, dx: number, dy: number) {
    await page.locator(GRID).evaluate((g, d) => {
        const mk = (x: number, y: number) => new Touch({ identifier: 1, target: g, clientX: x, clientY: y });
        const fire = (type: string, touches: Touch[], changed: Touch[]) =>
            g.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches, targetTouches: touches, changedTouches: changed }));
        const a = mk(200, 300);
        const b = mk(200 + d.dx, 300 + d.dy);
        fire("touchstart", [a], [a]);
        fire("touchmove", [b], [b]);
        fire("touchend", [], [b]);
    }, { dx, dy });
}

/** Simula pestaña oculta/visible: sobreescribe hidden/visibilityState y despacha el evento. */
async function setHidden(page: Page, hidden: boolean) {
    await page.evaluate((h) => {
        Object.defineProperty(document, "hidden", { configurable: true, get: () => h });
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => (h ? "hidden" : "visible") });
        document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);
}

test.describe("autoplay de destacados", () => {
    test("avanza solo", async ({ page }) => {
        await gotoHome(page);
        await expect.poll(() => scrollLeft(page), { timeout: 8000 }).toBeGreaterThan(0);
    });

    test("no avanza con hover", async ({ page }) => {
        await gotoHome(page);
        await page.locator(GRID).hover();
        await page.waitForTimeout(5500);
        expect(await scrollLeft(page)).toBe(0);
    });

    test("tras click en flecha no vuelve a avanzar solo", async ({ page }) => {
        await gotoHome(page);
        await page.locator("#homeFeaturedNext").click();
        await expect.poll(() => scrollLeft(page)).toBeGreaterThan(0);
        // sacar mouse y foco: que la pausa por hover/foco no tape el "stop"
        await page.mouse.move(0, 0);
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await page.waitForTimeout(500); // termina el scroll suave
        const after = await scrollLeft(page);
        await page.waitForTimeout(5500);
        expect(await scrollLeft(page)).toBe(after);
    });

    test("el avance es gradual, termina alineado a una card y restaura el snap", async ({ page }) => {
        await gotoHome(page);
        // muestrea scrollLeft por frame desde que arranca el avance hasta que se estabiliza
        const r = await page.locator(GRID).evaluate(
            (g) =>
                new Promise<{ seen: number[]; end: number; step: number; snap: string }>((resolve, reject) => {
                    const step = (g.children[1] as HTMLElement).offsetLeft - (g.children[0] as HTMLElement).offsetLeft;
                    const seen: number[] = [];
                    const t0 = performance.now();
                    let still = 0;
                    const tick = () => {
                        const v = g.scrollLeft;
                        if (seen.length || v > 0) {
                            if (seen[seen.length - 1] === v) still++;
                            else still = 0;
                            seen.push(v);
                        }
                        if (seen.length && still > 30) return resolve({ seen, end: v, step, snap: (g as HTMLElement).style.scrollSnapType });
                        if (performance.now() - t0 > 9000) return reject(new Error("el autoplay no avanzó"));
                        requestAnimationFrame(tick);
                    };
                    requestAnimationFrame(tick);
                }),
        );
        const mid = new Set(r.seen.filter((v) => v > 0 && v < r.end - 1));
        expect(mid.size, `posiciones intermedias: ${[...mid]}`).toBeGreaterThan(5);
        expect(Math.abs(r.end - r.step)).toBeLessThan(2);
        expect(r.snap).toBe("");
    });

    test("un click en flecha en plena animación la cancela y queda alineado", async ({ page }) => {
        await gotoHome(page);
        const r = await page.locator(GRID).evaluate(
            (g) =>
                new Promise<{ snap: string; step: number }>((resolve, reject) => {
                    const step = (g.children[1] as HTMLElement).offsetLeft - (g.children[0] as HTMLElement).offsetLeft;
                    const t0 = performance.now();
                    const tick = () => {
                        if (g.scrollLeft > 20) {
                            (document.querySelector("#homeFeaturedNext") as HTMLElement).click();
                            return resolve({ snap: (g as HTMLElement).style.scrollSnapType, step });
                        }
                        if (performance.now() - t0 > 9000) return reject(new Error("el autoplay no avanzó"));
                        requestAnimationFrame(tick);
                    };
                    requestAnimationFrame(tick);
                }),
        );
        expect(r.snap).toBe(""); // el click restauró el snap antes de que corra la flecha
        await page.waitForTimeout(1500);
        const end = await scrollLeft(page);
        const rem = end % r.step;
        expect(Math.min(rem, r.step - rem), `scrollLeft=${end} step=${r.step}`).toBeLessThan(2);
        expect(await page.locator(GRID).evaluate((g) => (g as HTMLElement).style.scrollSnapType)).toBe("");
    });

    test("un gesto táctil horizontal detiene el autoplay", async ({ page }) => {
        await gotoHome(page);
        await swipe(page, -60, 5);
        await page.waitForTimeout(5500);
        expect(await scrollLeft(page)).toBe(0);
    });

    test("un gesto táctil vertical no detiene el autoplay", async ({ page }) => {
        await gotoHome(page);
        await swipe(page, 3, 80);
        await expect.poll(() => scrollLeft(page), { timeout: 8000 }).toBeGreaterThan(0);
    });

    test("el stop por flecha sobrevive a ir a /catalogo y volver con el logo", async ({ page }) => {
        await gotoHome(page);
        await page.locator("#homeFeaturedNext").click();
        await expect.poll(() => scrollLeft(page)).toBeGreaterThan(0);
        await page.evaluate(() => ((window as any).__spa = 1));
        await page.locator('.nav-link[href="/catalogo"]').first().click();
        await expect(page).toHaveURL(/\/catalogo/, { timeout: 30000 }); // next dev compila /catalogo en frío
        await page.locator("a.logo-link").first().click(); // <Link>: navegación client-side, sin recargar
        await expect(page.locator("#homeFeaturedNext")).toBeEnabled();
        expect(await page.evaluate(() => (window as any).__spa)).toBe(1); // sin recarga completa
        await page.locator(GRID).scrollIntoViewIfNeeded(); // en viewport: sin esto el autoplay no correría igual
        await page.mouse.move(0, 0);
        await page.waitForTimeout(5500);
        expect(await scrollLeft(page)).toBe(0);
    });

    test("no avanza con prefers-reduced-motion", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await gotoHome(page);
        await page.waitForTimeout(5500);
        expect(await scrollLeft(page)).toBe(0);
    });
});

test.describe("título de pestaña", () => {
    test("carrito vacío: alterna y restaura al volver", async ({ page }) => {
        await disableLightsOut(page);
        await page.goto("/");
        const original = await page.title();
        // TabTitle escucha recién al hidratar: re-despachar hasta que enganche (idempotente)
        await expect.poll(async () => (await setHidden(page, true), page.title())).toBe("Volvé a boxes 🏁");
        await expect.poll(() => page.title(), { timeout: 8000 }).toBe("VOLT Culture");
        await expect.poll(() => page.title(), { timeout: 8000 }).toBe("Volvé a boxes 🏁");
        await setHidden(page, false);
        await expect.poll(() => page.title()).toBe(original);
        // y no vuelve a cambiar solo
        await page.waitForTimeout(2500);
        expect(await page.title()).toBe(original);
    });

    test("carrito con items: muestra la cantidad, alterna y restaura", async ({ page }) => {
        await seedCart(page, [
            { id: "e2e-a", title: "A", price: 100, quantity: 2, image: "/x.jpg" },
            { id: "e2e-b", title: "B", price: 100, quantity: 1, image: "/x.jpg" },
        ]);
        await disableLightsOut(page);
        await page.goto("/");
        await expect(page.locator("#cartBadge")).toHaveText("3"); // carrito hidratado
        const original = await page.title();
        await expect.poll(async () => (await setHidden(page, true), page.title())).toBe("(3) Te quedó algo en el carrito");
        await expect.poll(() => page.title(), { timeout: 8000 }).toBe("Volvé a boxes 🏁");
        await setHidden(page, false);
        await expect.poll(() => page.title()).toBe(original);
    });

    test("si Next cambia el título con la pestaña oculta, vuelve con ese y no con el viejo", async ({ page }) => {
        await disableLightsOut(page);
        await page.goto("/");
        // esperar la hidratación: Next re-escribe el título al hidratar y pisaría el "X"
        await expect(page.locator("#homeFeaturedNext")).toBeEnabled();
        await expect.poll(async () => (await setHidden(page, true), page.title())).toBe("Volvé a boxes 🏁");
        await page.evaluate(() => (document.title = "X"));
        await setHidden(page, false);
        await expect.poll(() => page.title()).toBe("X");
    });
});
