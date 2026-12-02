/**
 * tests/firestore-rules.test.mjs — reglas de `orders` contra el emulador de Firestore (REST).
 * Correr: firebase emulators:exec --only firestore --project demo-volt "node tests/firestore-rules.test.mjs"
 * Tokens sin firmar (alg: none): el emulador los acepta. Seed con `Bearer owner` (saltea las reglas).
 */
import assert from "node:assert/strict";

const HOST = process.env.FIRESTORE_EMULATOR_HOST;
if (!HOST) {
    console.error("Falta FIRESTORE_EMULATOR_HOST: correr con `firebase emulators:exec --project demo-volt` (nunca contra el Firestore real).");
    process.exit(1);
}
const PROJECT = "demo-volt";
const ROOT = `http://${HOST}/v1/projects/${PROJECT}/databases/(default)/documents`;

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function token(claims) {
    return `${b64({ alg: "none", typ: "JWT" })}.${b64({
        iss: `https://securetoken.google.com/${PROJECT}`,
        aud: PROJECT,
        auth_time: 0,
        iat: 0,
        exp: 9999999999,
        firebase: { sign_in_provider: "password" },
        ...claims,
    })}.`;
}

const OWNER = "cliente@example.com";
const T = {
    verified: token({ sub: "u1", user_id: "u1", email: OWNER, email_verified: true }),
    unverified: token({ sub: "u2", user_id: "u2", email: OWNER, email_verified: false }),
    otherVerified: token({ sub: "u3", user_id: "u3", email: "otro@example.com", email_verified: true }),
    noClaim: token({ sub: "u5", user_id: "u5", email: OWNER }), // sin claim email_verified
    noEmail: token({ sub: "u6", user_id: "u6", email_verified: true }), // sin email
    adminUnverified: token({ sub: "u4", user_id: "u4", email: "admin@example.com", email_verified: false, admin: true }),
};

async function call(method, path, bearer, body) {
    const res = await fetch(`${ROOT}${path}`, {
        method,
        headers: { "Content-Type": "application/json", ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}) },
        body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, json: await res.json().catch(() => null) };
}
const status = async (...a) => (await call(...a)).status;

const getOrder = (bearer) => status("GET", "/orders/o1", bearer);
// MISMA query que app/mis-pedidos/page.tsx: where("customer.email", "==", email)
const queryRaw = (bearer, email = OWNER) =>
    call("POST", ":runQuery", bearer, {
        structuredQuery: {
            from: [{ collectionId: "orders" }],
            where: { fieldFilter: { field: { fieldPath: "customer.email" }, op: "EQUAL", value: { stringValue: email } } },
        },
    });

const queryOrders = async (bearer, email) => (await queryRaw(bearer, email)).status;
// Status 200 y además devuelve o1 (no solo "no falló")
const queryReturnsO1 = async (bearer) => {
    const r = await queryRaw(bearer);
    return r.status === 200 && r.json.some((x) => x.document?.name.endsWith("/orders/o1")) ? 200 : -1;
};

// Seed (Bearer owner = admin del emulador)
const seed = await status("PATCH", "/orders/o1", "owner", {
    fields: { customer: { mapValue: { fields: { email: { stringValue: OWNER } } } } },
});
assert.equal(seed, 200, "seed falló");

const cases = [
    ["dueño verificado: get", () => getOrder(T.verified), 200],
    ["dueño verificado: query por customer.email devuelve o1", () => queryReturnsO1(T.verified), 200],
    ["mismo email sin verificar: get denegado", () => getOrder(T.unverified), 403],
    ["mismo email sin verificar: query denegada", () => queryOrders(T.unverified), 403],
    ["token sin claim email_verified: get denegado", () => getOrder(T.noClaim), 403],
    ["token sin claim email_verified: query denegada", () => queryOrders(T.noClaim), 403],
    ["token sin email: get denegado", () => getOrder(T.noEmail), 403],
    ["token sin email: query denegada", () => queryOrders(T.noEmail), 403],
    ["otro email verificado: get denegado", () => getOrder(T.otherVerified), 403],
    ["otro email verificado: query al email ajeno denegada", () => queryOrders(T.otherVerified), 403],
    ["anónimo: get denegado", () => getOrder(null), 403],
    ["anónimo: query denegada", () => queryOrders(null), 403],
    ["admin sin verificar: get", () => getOrder(T.adminUnverified), 200],
    ["admin sin verificar: query devuelve o1", () => queryReturnsO1(T.adminUnverified), 200],
    ["escritura de cliente denegada (dueño verificado)", () => status("PATCH", "/orders/o1", T.verified, { fields: { x: { stringValue: "1" } } }), 403],
    ["escritura de cliente denegada (admin)", () => status("PATCH", "/orders/o1", T.adminUnverified, { fields: { x: { stringValue: "1" } } }), 403],
];

let fail = 0;
for (const [name, run, expected] of cases) {
    const got = await run();
    const ok = got === expected;
    if (!ok) fail++;
    console.log(`${ok ? "ok  " : "FAIL"} ${name} (esperado ${expected}, got ${got})`);
}
if (fail) {
    console.error(`${fail} caso(s) fallaron`);
    process.exit(1);
}
console.log(`\n${cases.length}/${cases.length} casos OK`);
