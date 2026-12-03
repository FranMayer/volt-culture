import type { MetadataRoute } from 'next';
import { getAllForServer } from '@/lib/products';
import { PRODUCTION_LINES, productPath } from '@/lib/catalog-helpers';
import { siteUrl } from '@/lib/seo';

// Reemplaza legacy/sitemap.xml (estático). about/envios/novedades ya existen
// como rutas del App Router (F8) y se listan acá. mis-pedidos/success/pending/
// failure/admin se omiten a propósito: son privadas o transitorias, no páginas
// para indexar.
// ISR: se regenera cada hora y on-demand desde /api/revalidate.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    const base = siteUrl();

    const staticEntries: MetadataRoute.Sitemap = [
        { url: `${base}/`, changeFrequency: 'weekly', priority: 1.0 },
        { url: `${base}/catalogo`, changeFrequency: 'daily', priority: 0.95 },
        ...PRODUCTION_LINES.map((l) => ({
            url: `${base}/catalogo/${l.id.toLowerCase()}`,
            changeFrequency: 'daily' as const,
            priority: 0.9,
        })),
        { url: `${base}/personalizacion`, changeFrequency: 'monthly', priority: 0.7 },
        { url: `${base}/novedades`, changeFrequency: 'weekly', priority: 0.7 },
        { url: `${base}/about`, changeFrequency: 'monthly', priority: 0.5 },
        { url: `${base}/envios`, changeFrequency: 'monthly', priority: 0.5 },
    ];

    // getAllForServer() nunca devuelve SAMPLE_PRODUCTS: en build con Firestore
    // caído el sitemap queda con solo las páginas estáticas; en runtime tira y
    // Next conserva el último sitemap bueno.
    const products = await getAllForServer();
    const productEntries: MetadataRoute.Sitemap = products.map((product) => ({
        url: `${base}${productPath(product)}`,
        changeFrequency: 'weekly',
        priority: 0.8,
    }));
    return [...staticEntries, ...productEntries];
}
