import type { Metadata } from "next";
import { getAllForServer, productForClient } from "@/lib/products";
import { pageMetadata } from "@/lib/seo";
import CatalogView from "@/components/catalog/CatalogView";

// title/description portados de legacy/pages/catalogo.html <head>; canonical +
// OG los agrega pageMetadata (lib/seo.ts).
export const metadata: Metadata = pageMetadata({
  path: "/catalogo",
  title: "Tienda VOLT | Streetwear F1 y motorsport — Comprá online | Argentina",
  description:
    "Shop VOLT: remeras, buzos y streetwear motorsport y F1. Talles, colores y pago con Mercado Pago. Envíos a todo Argentina.",
});

// ISR: el catálogo se renderiza en el server (H1, grilla y links a /producto/
// en el HTML para crawlers sin JS) y se revalida cada hora. No se usa la prop
// `searchParams` de la página: forzaría render dinámico; los filtros y el
// deep-link `?product=` los resuelve CatalogView en el cliente.
export const revalidate = 3600;

export default async function CatalogoPage() {
  // [] solo si el build corrió sin Firestore: CatalogView hace su fetch de
  // cliente como antes. En runtime un fallo tira y Next conserva la última
  // página buena.
  const products = (await getAllForServer()).map(productForClient);
  return <CatalogView initialProducts={products} />;
}
