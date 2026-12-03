import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getAllForServer, productForClient } from "@/lib/products";
import { PRODUCTION_LINES } from "@/lib/catalog-helpers";
import { pageMetadata, siteUrl } from "@/lib/seo";
import CatalogView from "@/components/catalog/CatalogView";

// Página indexable por estética (/catalogo/f1, /tc, /jdm, /gt): mismo catálogo
// que /catalogo, con title/description/H1/intro propios (PRODUCTION_LINES).
// Mismo criterio ISR que /catalogo: sin `searchParams`, `?cat=` y `?product=`
// los resuelve CatalogView en el cliente.
export const revalidate = 3600;
// NO poner `false`: con dynamicParams=false, revalidatePath('/catalogo/f1') (admin,
// /api/revalidate) deja la página expirada y `next start` responde 404 hasta el
// próximo build. Con true se regenera on-demand; la estética desconocida sigue
// siendo 404 por el notFound() del componente.
export const dynamicParams = true;

type Params = { line: string };

export function generateStaticParams(): Params[] {
  return PRODUCTION_LINES.map((l) => ({ line: l.id.toLowerCase() }));
}

// Case-insensitive: /catalogo/F1 sirve la misma página y su canonical es la
// minúscula. Un permanentRedirect() acá se cachea (ISR) bajo la clave en
// minúscula y termina redirigiendo también a /catalogo/f1 (loop): no usarlo.
const findLine = (slug: string) => PRODUCTION_LINES.find((l) => l.id.toLowerCase() === slug.toLowerCase());

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const line = findLine((await params).line);
  if (!line) return {};
  return pageMetadata({
    path: `/catalogo/${line.id.toLowerCase()}`,
    title: line.title,
    description: line.description,
  });
}

export default async function CatalogoLinePage({ params }: { params: Promise<Params> }) {
  const line = findLine((await params).line);
  if (!line) notFound();
  // Todos los productos (no solo los de la línea): la barra de filtros cuenta
  // por cada opción; CatalogView filtra por `line`.
  const products = (await getAllForServer()).map(productForClient);
  const base = siteUrl();
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Inicio", item: `${base}/` },
      { "@type": "ListItem", position: 2, name: "Catálogo", item: `${base}/catalogo` },
      { "@type": "ListItem", position: 3, name: line.heading, item: `${base}/catalogo/${line.id.toLowerCase()}` },
    ],
  };
  return (
    <>
      {/* Mismo escape que la página de producto. */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd).replace(/</g, "\\u003c") }}
      />
      <CatalogView initialProducts={products} line={line.id} />
    </>
  );
}
