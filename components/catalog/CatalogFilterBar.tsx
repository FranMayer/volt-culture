"use client";

import { useEffect, useRef } from "react";
import { PRODUCTION_LINES, ALL_CATEGORIES, catalogHref } from "@/lib/catalog-helpers";

export type FilterState = { line: string; category: string };

type Item = { key: string; label: string; href: string; active: boolean; title?: string; soon?: boolean; onPick: () => void };

// Dos filtros ORTOGONALES (prenda principal × estética secundaria), no un árbol
// línea->categorías: VOLT es cultura automotriz, la estética es una lente sobre
// el mismo catálogo.
export default function CatalogFilterBar({
  filterState,
  onSelect,
  counts,
}: {
  filterState: FilterState;
  onSelect: (next: FilterState) => void;
  /** Productos por estética y por prenda en todo el catálogo; null mientras
   *  carga (sin datos no se puede distinguir "vacío" de "todavía no llegó", así
   *  que nada muestra PRONTO). Una opción en 0 se muestra como PRONTO, sin
   *  hardcodear nada: aparece sola cuando se sube el primer producto. */
  counts: { line: Record<string, number>; category: Record<string, number> } | null;
}) {
  const barRef = useRef<HTMLElement>(null);

  // is-overflowing: la fila desborda (solo entonces el fade de mobile).
  useEffect(() => {
    const rows = barRef.current?.querySelectorAll<HTMLElement>(".filter-bar__row") ?? [];
    const ro = new ResizeObserver(() =>
      rows.forEach((r) => r.classList.toggle("is-overflowing", r.scrollWidth > r.clientWidth))
    );
    rows.forEach((r) => ro.observe(r));
    return () => ro.disconnect();
  }, []);

  // Deja visible el link activo de cada fila. scrollLeft y no scrollIntoView:
  // este último también mueve la página en vertical.
  useEffect(() => {
    barRef.current?.querySelectorAll<HTMLElement>(".filter-bar__row").forEach((row) => {
      const a = row.querySelector<HTMLElement>("a[aria-current]");
      if (!a) return;
      const r = row.getBoundingClientRect();
      const l = a.getBoundingClientRect();
      if (l.left < r.left) row.scrollLeft += l.left - r.left - 16;
      else if (l.right > r.right) row.scrollLeft += l.right - r.right + 56; // 56: fuera de la zona del fade
    });
    // !!counts: al llegar los datos aparecen los badges PRONTO y los links se ensanchan
  }, [filterState.line, filterState.category, !!counts]);

  const prenda: Item[] = [
    {
      key: "cat-all",
      label: "Todo",
      href: catalogHref({ ...filterState, category: "all" }),
      active: filterState.category === "all",
      onPick: () => onSelect({ ...filterState, category: "all" }),
    },
    ...ALL_CATEGORIES.map((cat) => ({
      key: `cat-${cat}`,
      label: cat,
      href: catalogHref({ ...filterState, category: cat }),
      active: filterState.category === cat,
      soon: !!counts && !counts.category[cat],
      onPick: () => onSelect({ ...filterState, category: cat }),
    })),
  ];

  const estetica: Item[] = [
    {
      key: "line-all",
      label: "Todas",
      href: catalogHref({ ...filterState, line: "all" }),
      active: filterState.line === "all",
      onPick: () => onSelect({ ...filterState, line: "all" }),
    },
    ...PRODUCTION_LINES.map((l) => ({
      key: `line-${l.id}`,
      label: l.label,
      href: catalogHref({ ...filterState, line: l.id }),
      title: l.blurb,
      active: filterState.line === l.id,
      soon: !!counts && !counts.line[l.id],
      onPick: () => onSelect({ ...filterState, line: l.id }),
    })),
  ];

  // Las opciones sin productos (PRONTO) van al final; sort es estable, así que
  // "Todo"/"Todas" queda primero y el resto conserva su orden.
  const bySoon = (a: Item, b: Item) => Number(!!a.soon) - Number(!!b.soon);
  prenda.sort(bySoon);
  estetica.sort(bySoon);

  // <a> real: cada filtro tiene URL propia (copiable, compartible). El click
  // normal lo maneja el router; ctrl/cmd/shift/alt y middle-click caen en el
  // comportamiento nativo.
  const render = (it: Item) => (
    <li key={it.key} title={it.title}>
      <a
        href={it.href}
        className={it.soon ? "is-soon" : undefined}
        aria-current={it.active ? "page" : undefined}
        onClick={(e) => {
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          it.onPick();
        }}
      >
        {it.label}
        {it.soon && <span className="filter-bar__soon">PRONTO</span>}
      </a>
    </li>
  );

  return (
    <nav ref={barRef} className="filter-bar" aria-label="Filtros del catálogo">
      <ul className="filter-bar__row filter-bar__row--prenda" aria-label="Prenda">
        {prenda.map(render)}
      </ul>
      <div className="filter-bar__row filter-bar__row--estetica">
        <span className="filter-bar__label">Estética:</span>
        <ul aria-label="Estética">{estetica.map(render)}</ul>
      </div>
    </nav>
  );
}
