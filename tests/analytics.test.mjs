// Unit de lib/analytics/items.js. Uso: node tests/analytics.test.mjs
import assert from 'node:assert/strict';
import { toGaItems, gaItemsValue, allocateNetPrices } from '../lib/analytics/items.js';

const out = toGaItems([
    { id: 'p1', title: 'Remera', price: 1000, quantity: 2, image: '/x.jpg', variantColor: 'negro', variantSize: 'M', promo2x1: true },
    { id: 'p2', title: 'Gorra', price: '500', quantity: 1 },
    { id: 'p3', title: 'Buzo', price: 100, quantity: 1, variantSize: 'L' },
]);
assert.deepEqual(out[0], { item_id: 'p1', item_name: 'Remera', item_variant: 'negro / M', price: 1000, quantity: 2 });
assert.deepEqual(out[1], { item_id: 'p2', item_name: 'Gorra', price: 500, quantity: 1 });
assert.equal(out[2].item_variant, 'L');
assert.equal('image' in out[0], false, 'no filtra campos extra');
assert.equal(gaItemsValue(out), 2000 + 500 + 100);
assert.deepEqual(toGaItems(undefined), []);
// ── reparto proporcional de value neto ───────────────────────────────────
const near = (a, b) => assert.ok(Math.abs(a - b) < 0.5, `${a} ~ ${b}`);
// 2x1: lista 3000 (2 x 1500), neto 1500
let net = allocateNetPrices(toGaItems([{ id: 'a', title: 'A', price: 1500, quantity: 2 }]), 1500);
assert.equal(net[0].price, 750);
near(gaItemsValue(net), 1500);
// cupón 10% sobre 2 líneas: reparto proporcional al precio de lista
net = allocateNetPrices(toGaItems([{ id: 'a', title: 'A', price: 1000, quantity: 1 }, { id: 'b', title: 'B', price: 3000, quantity: 1 }]), 3600);
assert.deepEqual(net.map((i) => i.price), [900, 2700]);
near(gaItemsValue(net), 3600);
// redondeo a centavos
net = allocateNetPrices(toGaItems([{ id: 'a', title: 'A', price: 100, quantity: 3 }]), 100);
assert.equal(net[0].price, 33.33);
// items vacíos / precio inválido / value inválido: sin división por cero ni NaN
assert.deepEqual(allocateNetPrices([], 500), []);
const bad = toGaItems([{ id: 'a', title: 'A', price: 'x', quantity: 1 }]);
assert.deepEqual(allocateNetPrices(bad, 500), bad);
assert.deepEqual(allocateNetPrices(out, NaN), out);
assert.equal(allocateNetPrices(toGaItems([{ id: 'a', title: 'A', price: 10, quantity: 1 }]), -5)[0].price, 0);
console.log('analytics.test.mjs OK');
