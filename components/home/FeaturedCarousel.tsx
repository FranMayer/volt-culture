"use client";

import { useEffect, useRef, useState } from "react";
import type { Product } from "@/lib/types";
import { getAll, getProductImageFallback, pickFeatured } from "@/lib/products";
import { getProductGallery, productPath } from "@/lib/catalog-helpers";
import { prefersReducedMotion } from "@/lib/motion/prefersReducedMotion";

const FALLBACK_IMG = getProductImageFallback();
// legacy/index.html:1503 `data-limit="8"` on #homeFeaturedGrid (ver FEATURED_LIMIT en lib/products.ts).
const LIMIT = 8;
// El stop del usuario dura hasta recargar, aunque navegue con <Link> y vuelva a la home.
// A nivel de módulo y fuera del cleanup (StrictMode desmonta/remonta el efecto).
let autoplayStopped = false;
// Duración del avance automático (las flechas siguen con scroll smooth nativo).
const AUTOPLAY_SLIDE_MS = 1000;

type Status = "loading" | "ready" | "empty" | "error";

// Port of legacy/js/home-featured.js — same "featured" selection criterion
// (featured === true, sorted by featuredOrder, fallback to all products) and
// same carousel scroll-by-card-width behavior. Reuses lib/products.ts
// (getAll) and lib/catalog-helpers.ts (getProductGallery, same image
// selection as ProductCard/CatalogView) instead of re-implementing the data
// layer.
//
// Los destacados llegan del server (`initialProducts`, ISR de la home) ya
// elegidos con este mismo criterio, así las cards y sus links a /producto/ van
// en el HTML. Si llega [] (el build corrió sin Firestore) queda el fetch
// de cliente de siempre: la grilla arranca vacía (flechas `disabled`) y se
// llena tras el mount. Nada acá lee window/Date/Math.random en el render, así
// que SSR y primer render de cliente coinciden (sin hydration mismatch).

export default function FeaturedCarousel({ initialProducts = [] }: { initialProducts?: Product[] }) {
  const [status, setStatus] = useState<Status>(initialProducts.length ? "ready" : "loading");
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const gridRef = useRef<HTMLDivElement>(null);
  const [prevDisabled, setPrevDisabled] = useState(true);
  const [nextDisabled, setNextDisabled] = useState(true);

  useEffect(() => {
    if (initialProducts.length) return;
    let cancelled = false;
    (async () => {
      try {
        const featured = pickFeatured(await getAll());
        if (cancelled) return;
        setProducts(featured);
        setStatus(featured.length ? "ready" : "empty");
      } catch (err) {
        console.error("home-featured:", err);
        if (!cancelled) {
          setProducts([]);
          setStatus("error");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const updateArrows = () => {
    const grid = gridRef.current;
    if (!grid) return;
    setPrevDisabled(grid.scrollLeft <= 0);
    setNextDisabled(grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 1);
  };

  useEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    updateArrows();
    grid.addEventListener("scroll", updateArrows, { passive: true });
    window.addEventListener("resize", updateArrows);
    return () => {
      grid.removeEventListener("scroll", updateArrows);
      window.removeEventListener("resize", updateArrows);
    };
  }, [products]);

  function step(): number {
    const grid = gridRef.current;
    const card = grid?.firstElementChild as HTMLElement | null;
    if (!grid || !card) return 0;
    const gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
    return card.getBoundingClientRect().width + gap;
  }

  function behavior(): ScrollBehavior {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  }

  // Autoplay: cada 4 s avanza una card (vuelve al inicio al llegar al final).
  // Las condiciones de pausa se chequean dentro del tick, sin estado de React.
  // Si el usuario toca una flecha, desliza con el dedo o scrollea en horizontal
  // con rueda/trackpad, se detiene hasta recargar.
  useEffect(() => {
    const grid = gridRef.current;
    const box = grid?.parentElement;
    if (!grid || !box || autoplayStopped || prefersReducedMotion()) return;
    const canHover = window.matchMedia("(hover: hover)").matches;
    let touching = false;
    let startX = 0;
    let startY = 0;
    let raf = 0;
    // El snap mandatory pelea con escribir scrollLeft frame a frame: se apaga
    // mientras dura la animación y se restaura al terminar o cancelar.
    const cancelAnim = () => {
      window.cancelAnimationFrame(raf);
      grid.style.scrollSnapType = "";
    };
    const slideTo = (to: number) => {
      const from = grid.scrollLeft;
      const t0 = performance.now();
      grid.style.scrollSnapType = "none";
      const frame = (now: number) => {
        const p = Math.min((now - t0) / AUTOPLAY_SLIDE_MS, 1);
        grid.scrollLeft = from + (to - from) * (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
        if (p < 1) raf = window.requestAnimationFrame(frame);
        else grid.style.scrollSnapType = "";
      };
      raf = window.requestAnimationFrame(frame);
    };
    const timer = window.setInterval(() => {
      if (document.hidden || touching) return;
      if (grid.scrollWidth <= grid.clientWidth + 1) return;
      const r = grid.getBoundingClientRect();
      if (r.bottom <= 0 || r.top >= window.innerHeight) return;
      if (box.matches(":focus-within") || (canHover && box.matches(":hover"))) return;
      if (grid.scrollLeft + grid.clientWidth >= grid.scrollWidth - 1) slideTo(0);
      else slideTo(Math.min(grid.scrollLeft + step(), grid.scrollWidth - grid.clientWidth));
    }, 4000);
    const stop = () => window.clearInterval(timer);
    const userStop = () => {
      autoplayStopped = true;
      stop();
      cancelAnim();
    };
    // En captura: tiene que correr antes que el onClick de React de la flecha,
    // así el scrollBy de la flecha no arranca con el snap apagado.
    const onClick = (e: Event) => {
      if ((e.target as Element).closest(".hero-featured__arrow")) userStop();
    };
    // El gesto se decide por desplazamiento (no por scrollLeft): un scroll vertical
    // durante una animación del autoplay también cambia scrollLeft.
    const onTouchStart = (e: TouchEvent) => {
      cancelAnim();
      if (touching) return; // multitouch: solo cuenta el primer dedo
      touching = true;
      startX = e.changedTouches[0].clientX;
      startY = e.changedTouches[0].clientY;
    };
    const onTouchEnd = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      const dx = Math.abs(t.clientX - startX);
      const dy = Math.abs(t.clientY - startY);
      if (dx > dy && dx > 10) userStop();
      touching = Array.from(e.touches).some((x) => grid.contains(x.target as Node));
    };
    const onWheel = (e: WheelEvent) => {
      cancelAnim();
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) userStop();
    };
    box.addEventListener("click", onClick, true);
    box.addEventListener("pointerdown", cancelAnim, { passive: true });
    grid.addEventListener("touchstart", onTouchStart, { passive: true });
    grid.addEventListener("touchend", onTouchEnd, { passive: true });
    grid.addEventListener("touchcancel", onTouchEnd, { passive: true });
    grid.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      stop();
      cancelAnim();
      box.removeEventListener("click", onClick, true);
      box.removeEventListener("pointerdown", cancelAnim);
      grid.removeEventListener("touchstart", onTouchStart);
      grid.removeEventListener("touchend", onTouchEnd);
      grid.removeEventListener("touchcancel", onTouchEnd);
      grid.removeEventListener("wheel", onWheel);
    };
  }, []);

  return (
    <aside className="hero-featured" aria-labelledby="home-featured-heading">
      <div className="hero-featured__head">
        <div>
          <h2 className="hero-featured__title" id="home-featured-heading">
            Destacados
          </h2>
        </div>
        <a className="hero-featured__link" href="/catalogo">
          Ver tienda →
        </a>
      </div>
      {/* Solo en el DOM si hay algo que decir: con productos listos no queda el
          texto "Pronto cargaremos..." escondido en el HTML. */}
      {(status === "empty" || status === "error") && (
        <p className="home-featured__status" id="homeFeaturedStatus">
          {status === "error"
            ? "No pudimos cargar productos. Probá el shop."
            : "Pronto cargaremos el catálogo acá. Entrá al shop para ver todo."}
        </p>
      )}
      <div className="hero-featured__carousel">
        <div
          className="home-featured__grid home-featured__grid--carousel"
          id="homeFeaturedGrid"
          data-limit={LIMIT}
          ref={gridRef}
        >
          {products.map((p) => {
            const gallery = getProductGallery(p, FALLBACK_IMG);
            const img = gallery[0] || p.image || FALLBACK_IMG;
            const name = p.name || "Producto";
            return (
              <article className="home-featured-card" key={p.id}>
                <a href={productPath(p)} className="home-featured-card__link" aria-label={`Ver ${name}`}>
                  <div className="home-featured-card__media">
                    <img
                      src={img}
                      alt={name}
                      className="home-featured-card__img"
                      width={480}
                      height={600}
                      loading="lazy"
                      decoding="async"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = FALLBACK_IMG;
                      }}
                    />
                    <div className="home-featured-card__overlay" aria-hidden="true">
                      <span className="home-featured-card__cta">Ver en shop</span>
                    </div>
                  </div>
                  <div className="home-featured-card__body">
                    <h3 className="home-featured-card__title">{name}</h3>
                    <p className="home-featured-card__price">${p.price.toLocaleString("es-AR")}</p>
                  </div>
                </a>
              </article>
            );
          })}
        </div>
        <button
          type="button"
          className="hero-featured__arrow"
          id="homeFeaturedPrev"
          aria-label="Anterior"
          disabled={prevDisabled}
          onClick={() => gridRef.current?.scrollBy({ left: -step(), behavior: behavior() })}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <button
          type="button"
          className="hero-featured__arrow"
          id="homeFeaturedNext"
          aria-label="Siguiente"
          disabled={nextDisabled}
          onClick={() => gridRef.current?.scrollBy({ left: step(), behavior: behavior() })}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 18l6-6-6-6" />
          </svg>
        </button>
      </div>
    </aside>
  );
}
