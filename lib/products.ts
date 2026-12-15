/**
 * lib/products.ts — capa de datos de productos (glue de Firestore).
 * Port de legacy/js/products-service.js al SDK Firestore modular. Isomórfico:
 * puede correr en server (F5 ISR) o en client (F4 catálogo) — usa
 * lib/firebase/client.ts, mismo proyecto Firestore que hoy, sin dependencias
 * solo-browser.
 *
 * La lógica sin Firestore (SAMPLE_PRODUCTS, normalización, saneo de imágenes)
 * vive en lib/products-data.js (plain JS, mismo patrón que lib/cart/reducer.js)
 * para que tests/products.test.mjs la ejercite con `node` plano.
 *
 * Diferencia deliberada con el original: legacy solo caía a SAMPLE_PRODUCTS
 * si `FirebaseConfig.isInitialized()` era false (config ausente/init fallido
 * al cargar la página); un error de red en la query en sí no tenía catch y
 * explotaba. Acá el fallback cubre además errores de Firestore en runtime
 * (try/catch alrededor del fetch), tal como pide la tarea de F4 — con el SDK
 * modular el `initializeApp` de lib/firebase/client.ts siempre "inicializa"
 * (usa defaults hardcodeados si faltan las env vars), así que el caso
 * "sin config" ya no puede detectarse igual; el try/catch es el equivalente
 * isomórfico correcto para ambos casos.
 */
import {
    collection,
    doc,
    getDoc,
    getDocs,
    query,
    where,
    addDoc,
    updateDoc,
    serverTimestamp,
    writeBatch,
    type Query,
    type DocumentData,
} from 'firebase/firestore';
import { db } from '@/lib/firebase/client';
import { SAMPLE_PRODUCTS, normalizeProduct, getFromSample, getProductImageFallback, sanitizeImageUrl } from '@/lib/products-data.js';
import type { Product } from '@/lib/types';
import { isAvailable } from '@/lib/catalog-helpers';

const COLLECTION = 'products';

async function getFromFirestore(category?: string | null, line?: string | null): Promise<Product[]> {
    const clauses = [where('active', '==', true)];
    if (category && category !== 'all') clauses.push(where('category', '==', category));
    const q: Query<DocumentData> = query(collection(db, COLLECTION), ...clauses);

    const snapshot = await getDocs(q);
    let products: Product[] = [];
    snapshot.forEach((d) => {
        products.push(normalizeProduct({ id: d.id, ...d.data() }));
    });

    if (line && line !== 'all') {
        const wanted = String(line).toUpperCase();
        products = products.filter((p) => p.line === wanted);
    }

    return products;
}

/** Todos los productos activos, opcionalmente filtrados por categoría y/o línea. */
export async function getAll(category?: string | null, line?: string | null): Promise<Product[]> {
    try {
        return await getFromFirestore(category, line);
    } catch (err) {
        console.error('lib/products: Firestore falló, usando SAMPLE_PRODUCTS', err);
        return getFromSample(category, line);
    }
}

/**
 * Productos activos para páginas server (ISR). A diferencia de getAll() NUNCA
 * devuelve SAMPLE_PRODUCTS: un fallback de demo no puede quedar cacheado en el
 * HTML.
 *
 * Ante error (o snapshot vacío servido desde caché, que es lo que getDocs
 * devuelve estando offline): en runtime TIRA, así Next descarta la
 * regeneración y sigue sirviendo la última página buena en vez de pisarla con
 * una vacía por 1h. Solo durante `next build` (no hay página previa que
 * conservar) loguea y devuelve [] — las páginas salen igual y el cliente
 * reintenta por su cuenta.
 */
export async function getAllForServer(): Promise<Product[]> {
    try {
        const snapshot = await getDocs(query(collection(db, COLLECTION), where('active', '==', true)));
        if (snapshot.empty && snapshot.metadata.fromCache) throw new Error('snapshot vacío desde caché (offline)');
        return snapshot.docs.map((d) => normalizeProduct({ id: d.id, ...d.data() }));
    } catch (err) {
        if (process.env.NEXT_PHASE === 'phase-production-build') {
            console.error('lib/products: Firestore falló al leer el catálogo durante el build', err);
            return [];
        }
        throw err;
    }
}

/**
 * Whitelist (no blacklist) de los campos que leen catálogo, home, ProductDetail
 * y los helpers. Un Product de Firestore puede traer Timestamps (createdAt/
 * updatedAt/deletedAt), que son instancias de clase: cruzar Server -> Client con
 * uno revienta con "Only plain objects can be passed to Client Components".
 * Whitelistear mata la clase de bug entera, no solo el campo que la disparó.
 */
export function productForClient(product: Product): Product {
    return {
        id: product.id,
        name: product.name,
        description: product.description,
        price: product.price,
        stock: product.stock,
        available: product.available,
        promo2x1: product.promo2x1,
        category: product.category,
        line: product.line,
        limited: product.limited,
        featured: product.featured,
        featuredOrder: product.featuredOrder,
        image: product.image,
        imageUrl: product.imageUrl,
        images: product.images,
        variantImages: product.variantImages,
        imagesByColor: product.imagesByColor,
        variants: product.variants,
        sizes: product.sizes,
        active: product.active,
    };
}

const FEATURED_LIMIT = 8;

/** Mismo criterio que legacy/js/home-featured.js: `featured` por featuredOrder, o todo el catálogo si no hay ninguno marcado. */
export function pickFeatured(all: Product[]): Product[] {
    // Agotados fuera: la vidriera de la home no muestra lo que no se puede comprar.
    all = all.filter((p) => isAvailable(p));
    const flagged = all
        .filter((p) => p.featured === true)
        .sort((a, b) => (a.featuredOrder ?? Infinity) - (b.featuredOrder ?? Infinity));
    return (flagged.length ? flagged : all).slice(0, FEATURED_LIMIT);
}

/** Un producto por id (activo o no — sin filtro `active`, igual que el original). */
export async function getById(id: string): Promise<Product | null> {
    try {
        const snap = await getDoc(doc(db, COLLECTION, id));
        if (snap.exists()) return normalizeProduct({ id: snap.id, ...snap.data() });
        return null;
    } catch (err) {
        console.error('lib/products: Firestore falló, usando SAMPLE_PRODUCTS', err);
        const sample = SAMPLE_PRODUCTS.find((p) => p.id === id) || null;
        return sample ? normalizeProduct(sample) : null;
    }
}

/** Categorías disponibles entre los productos activos. */
export async function getCategories(): Promise<string[]> {
    const products = await getAll();
    return [...new Set(products.map((p) => p.category))].sort();
}

// =====================================================
// ADMINISTRACIÓN (F9 — expuesto acá para que el panel admin no
// reimplemente el data layer; sin UI ni endpoint que lo llame todavía)
// =====================================================

/** Crea un producto nuevo (`active: true`). */
export async function create(productData: Record<string, unknown>): Promise<string> {
    const docRef = await addDoc(collection(db, COLLECTION), {
        ...productData,
        active: true,
        createdAt: serverTimestamp(),
    });
    return docRef.id;
}

/** Actualiza campos de un producto existente. */
export async function update(id: string, productData: Record<string, unknown>): Promise<void> {
    await updateDoc(doc(db, COLLECTION, id), {
        ...productData,
        updatedAt: serverTimestamp(),
    });
}

/** Soft delete: marca `active: false`. */
export async function remove(id: string): Promise<void> {
    await updateDoc(doc(db, COLLECTION, id), {
        active: false,
        deletedAt: serverTimestamp(),
    });
}

/** Todos los productos (incl. inactivos), orden por `createdAt` desc en cliente — sólo admin. */
export async function getAllAdmin(): Promise<Product[]> {
    const snapshot = await getDocs(collection(db, COLLECTION));
    const products: Product[] = [];
    snapshot.forEach((d) => {
        products.push({ id: d.id, ...d.data() } as Product);
    });

    // createdAt es un Timestamp de Firestore (o ausente en docs creados a
    // mano en consola) — no tipado en Product (declarado `unknown`), de ahí `any` acá.
    const millis = (ts: any): number => ts?.toMillis?.() ?? (ts?.seconds ? ts.seconds * 1000 : 0);
    products.sort((a, b) => millis(b.createdAt) - millis(a.createdAt));

    return products;
}

/** Importa SAMPLE_PRODUCTS a Firestore (setup inicial / demo). */
export async function importSampleProducts(): Promise<void> {
    const batch = writeBatch(db);
    SAMPLE_PRODUCTS.forEach((product) => {
        batch.set(doc(db, COLLECTION, product.id), {
            ...product,
            createdAt: serverTimestamp(),
        });
    });
    await batch.commit();
}

export { SAMPLE_PRODUCTS, getProductImageFallback, sanitizeImageUrl };
