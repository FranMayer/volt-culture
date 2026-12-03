/**
 * Ejercita la lógica pura de lib/catalog-helpers.js (port de legacy/js/catalog.js)
 * sin DOM/React/Firestore. Uso: node tests/catalog-helpers.test.mjs
 */
import assert from 'node:assert/strict';
import {
    isAvailable,
    isSizeAvailable,
    getImageForColor,
    getProductGallery,
    isHoodieProduct,
    getProductTypeLabel,
    defaultVariantSelection,
    slugify,
    productPath,
    matchFilterFromQuery,
    catalogHref,
    PRODUCTION_LINES,
    buildImageArray,
    sortAvailableFirst,
} from '../lib/catalog-helpers.js';

// ── isAvailable / isSizeAvailable: ver tests/availability.test.mjs para el
//    detalle exhaustivo (fallbacks de migración incluidos) — acá solo lo
//    imprescindible para no duplicar cobertura.
assert.equal(isAvailable({ available: true }), true);
assert.equal(isAvailable({ available: false }), false);
assert.equal(
    isAvailable({ available: true, sizes: [{ size: 'M', available: false }] }, 'M'),
    false,
    'producto disponible pero el talle puntual no'
);
assert.equal(
    isAvailable({ available: true, sizes: [{ size: 'M', available: false }] }, 'L'),
    true,
    'talle pedido no existe en sizes[] -> no bloquea'
);
assert.equal(isSizeAvailable({ size: 'M', available: true }), true);
assert.equal(isSizeAvailable({ size: 'M', available: false }), false);
assert.equal(isSizeAvailable({ size: 'M', stock: 3 }), true, 'sin available -> fallback a stock > 0');
assert.equal(isSizeAvailable(null), true, 'sin talle seleccionado no bloquea');

// ── getImageForColor: variantImages/imagesByColor y objetos en images[] ───
assert.equal(getImageForColor({ variantImages: { Negro: 'a.jpg' } }, 'Negro'), 'a.jpg');
assert.equal(getImageForColor({ imagesByColor: { Rojo: 'b.jpg' } }, 'Rojo'), 'b.jpg');
assert.equal(
    getImageForColor({ images: [{ color: 'Azul', url: 'c.jpg' }] }, 'Azul'),
    'c.jpg'
);
assert.equal(getImageForColor({}, ''), '', 'sin color -> vacío');
assert.equal(getImageForColor({}, 'Negro'), '', 'sin match -> vacío');

// ── getProductGallery: principal primero, sin duplicar ─────────────────────
assert.deepEqual(
    getProductGallery({ image: 'main.jpg', images: ['a.jpg', 'main.jpg'] }),
    ['a.jpg', 'main.jpg'],
    'main ya presente en images[] -> no se duplica ni se reordena'
);
assert.deepEqual(
    getProductGallery({ image: 'main.jpg', images: ['a.jpg'] }),
    ['main.jpg', 'a.jpg'],
    'main ausente de images[] -> se antepone (unshift)'
);
assert.deepEqual(getProductGallery({ image: 'main.jpg', images: [] }), ['main.jpg']);
assert.deepEqual(getProductGallery({ images: [{ url: 'x.jpg' }] }), ['x.jpg']);

// ── isHoodieProduct / getProductTypeLabel ──────────────────────────────────
assert.equal(isHoodieProduct({ category: 'Buzos' }), true);
assert.equal(isHoodieProduct({ category: 'Remeras', name: 'Hoodie negro' }), true);
assert.equal(isHoodieProduct({ category: 'Remeras', name: 'Remera x' }), false);
assert.equal(getProductTypeLabel({ category: 'Buzos' }), 'HOODIE');
assert.equal(getProductTypeLabel({ category: 'Remeras' }), 'REMERA');
assert.equal(getProductTypeLabel({ category: 'Gorras' }), 'GORRA');
assert.equal(getProductTypeLabel({ category: 'Autos a escala' }), 'ESCALA');
assert.equal(getProductTypeLabel({ category: 'Pantalones' }), 'PANTALONE', 'fallback: categoría sin "s" final, uppercased');
assert.equal(getProductTypeLabel({ category: '' }), '');

// ── defaultVariantSelection: color = primero de la lista (no tiene
//    disponibilidad propia); talle = primero disponible, o el primero igual ──
assert.deepEqual(
    defaultVariantSelection({
        variants: [{ color: 'Rojo', hex: '#f00' }, { color: 'Negro', hex: '#000' }],
        sizes: [{ size: 'S', available: false }, { size: 'M', available: true }],
    }),
    { selectedColor: 'Rojo', selectedSize: 'M' },
    'color siempre el primero de la lista'
);
assert.deepEqual(
    defaultVariantSelection({ variants: [{ color: 'Rojo' }], sizes: [{ size: 'S', available: false }] }),
    { selectedColor: 'Rojo', selectedSize: 'S' },
    'ningún talle disponible -> cae al primero igual'
);
assert.deepEqual(defaultVariantSelection({}), { selectedColor: '', selectedSize: '' });

// ── slugify / productPath ───────────────────────────────────────────────
assert.equal(slugify('Remera Ferrari F1'), 'remera-ferrari-f1');
assert.equal(slugify('Remera Ñandú / Édition!'), 'remera-nandu-edition');
assert.equal(slugify(''), 'producto');
assert.equal(productPath({ name: 'Remera Ferrari', id: 'ferrari-001' }), '/producto/remera-ferrari-ferrari-001');

// ── matchFilterFromQuery ──────────────────────────────────────
assert.equal(matchFilterFromQuery('', ''), null, 'sin params -> null (default se mantiene)');
assert.deepEqual(matchFilterFromQuery('f1', 'remeras'), { line: 'F1', category: 'Remeras' });
assert.deepEqual(matchFilterFromQuery('TC', ''), { line: 'TC', category: 'all' }, 'solo line -> category all');
assert.deepEqual(matchFilterFromQuery('jdm', ''), { line: 'JDM', category: 'all' }, 'estetica nueva');
assert.deepEqual(matchFilterFromQuery('gt', 'gorras'), { line: 'GT', category: 'Gorras' });
assert.deepEqual(matchFilterFromQuery('', 'shorts'), { line: 'all', category: 'Shorts' });
assert.deepEqual(
    matchFilterFromQuery('', 'gorras'),
    { line: 'all', category: 'Gorras' },
    'cat sin line -> gorras de todas las esteticas (los ejes son independientes)'
);
assert.deepEqual(
    matchFilterFromQuery('xx', 'remeras'),
    { line: 'all', category: 'Remeras' },
    'linea inexistente degrada a all, no descarta la categoria valida'
);

// ── buildImageArray: dedupe + absolutiza + varias fuentes (F5, mismo caso
//    que tests/product-page.test.mjs para la versión legacy de esta función) ─
const SITE = 'https://voltculture.com.ar';
assert.deepEqual(
    buildImageArray({
        image: '/multi/front.png',
        images: ['/multi/front.png', { url: '/multi/back.png' }],
        variantImages: { Rojo: '/multi/rojo.png' },
        imagesByColor: { Negro: { src: 'https://cdn.x/negro.png' } },
    }, SITE),
    [
        'https://voltculture.com.ar/multi/front.png',
        'https://voltculture.com.ar/multi/back.png',
        'https://voltculture.com.ar/multi/rojo.png',
        'https://cdn.x/negro.png',
    ],
    'buildImageArray dedupe + absolutiza'
);
assert.deepEqual(buildImageArray({}, SITE), [], 'buildImageArray sin imágenes -> vacío');

console.log('catalog-helpers.test.mjs OK');

// ── catalogHref: link propio por categoría, round-trip con matchFilterFromQuery ──
assert.equal(catalogHref({ line: 'all', category: 'all' }), '/catalogo', 'sin filtro -> URL limpia');
assert.equal(catalogHref({ line: 'F1', category: 'all' }), '/catalogo/f1');
assert.equal(catalogHref({ line: 'all', category: 'Remeras' }), '/catalogo?cat=remeras');
assert.equal(catalogHref({ line: 'F1', category: 'Remeras' }), '/catalogo/f1?cat=remeras');
assert.equal(catalogHref({ line: 'GT', category: 'all' }), '/catalogo/gt');
assert.equal(catalogHref({ line: 'JDM', category: 'Buzos' }), '/catalogo/jdm?cat=buzos');
assert.equal(catalogHref(), '/catalogo', 'sin argumento no explota');

for (const state of [
    { line: 'all', category: 'all' },
    { line: 'F1', category: 'all' },
    { line: 'all', category: 'Gorras' },
    { line: 'GT', category: 'Pantalones' },
    { line: 'TC', category: 'Remeras' },
    { line: 'F1', category: 'Remeras' },
    { line: 'JDM', category: 'all' },
]) {
    // la estética viaja en la ruta (/catalogo/<line>), la prenda en ?cat=
    const [path, qs] = catalogHref(state).split('?');
    const params = new URLSearchParams(qs || '');
    const seg = path.split('/')[2] || null;
    const back = matchFilterFromQuery(seg, params.get('cat')) ?? { line: 'all', category: 'all' };
    assert.deepEqual(back, state, `round-trip de ${JSON.stringify(state)}`);
}

// ── sortAvailableFirst: agotados al fondo, estable, sin mutar ──────────────
const mixed = [
    { id: 'a', available: false },
    { id: 'b', available: true },
    { id: 'c', available: false },
    { id: 'd', available: true },
    { id: 'e', available: true },
];
const mixedCopy = mixed.map((p) => ({ ...p }));
assert.deepEqual(
    sortAvailableFirst(mixed).map((p) => p.id),
    ['b', 'd', 'e', 'a', 'c'],
    'disponibles primero y orden relativo conservado dentro de cada grupo'
);
assert.deepEqual(mixed, mixedCopy, 'el array original no se modifica');
assert.deepEqual(sortAvailableFirst([]), []);

// ── PRODUCTION_LINES: copy SEO completo para /catalogo/<id> ─────────────────
for (const l of PRODUCTION_LINES) {
    for (const k of ['title', 'description', 'heading', 'intro']) {
        assert.ok(typeof l[k] === 'string' && l[k].length > 0, `${l.id}.${k} definido`);
    }
    assert.ok(l.description.length <= 200, `${l.id}.description razonable para meta`);
}
console.log('catalog-helpers line pages OK');
