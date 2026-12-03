import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  eslint: {
    // ponytail: no ESLint config yet, revisit if/when the project adds one
    ignoreDuringBuilds: true,
  },
  // Silences the "multiple lockfiles" warning caused by a stray
  // package-lock.json in the user's home dir outside this repo.
  outputFileTracingRoot: path.join(__dirname),
  async redirects() {
    return [
      // Links viejos /catalogo?line=f1 -> página propia. `cat`/`product` se
      // conservan solos (Next re-agrega el query); el `line` sobrante lo ignora
      // CatalogView en la ruta de estética, así que no hay loop.
      // `has.value` distingue mayúsculas: se generan todas las combinaciones
      // (?line=F1, ?line=Tc...) y todas apuntan a la página en minúscula.
      ...["f1", "tc", "jdm", "gt"].flatMap((line) =>
        [...line].reduce<string[]>(
          (acc, ch) => acc.flatMap((a) => [a + ch, a + ch.toUpperCase()]),
          [""]
        ).map((value) => ({
          source: "/catalogo",
          has: [{ type: "query" as const, key: "line", value }],
          destination: `/catalogo/${line}`,
          permanent: true,
        }))
      ),
      {
        source: "/pages/catalogo.html",
        destination: "/catalogo",
        permanent: true,
      },
      {
        source: "/producto/:slug.html",
        destination: "/producto/:slug",
        permanent: true,
      },
      {
        source: "/index.html",
        destination: "/",
        permanent: true,
      },
      // F7 — back_urls exactas que manda pages/api/create-preference.js
      // (sin tocar ese endpoint): /pages/{success,pending,failure}.html.
      // Cubre preferencias de MP creadas antes Y después de este redirect,
      // ya que create-preference.js sigue emitiendo el path .html tal cual.
      {
        source: "/pages/success.html",
        destination: "/success",
        permanent: true,
      },
      {
        source: "/pages/pending.html",
        destination: "/pending",
        permanent: true,
      },
      {
        source: "/pages/failure.html",
        destination: "/failure",
        permanent: true,
      },
      // F8 — páginas estáticas
      {
        source: "/pages/about.html",
        destination: "/about",
        permanent: true,
      },
      {
        source: "/pages/envios.html",
        destination: "/envios",
        permanent: true,
      },
      {
        source: "/pages/novedades.html",
        destination: "/novedades",
        permanent: true,
      },
      {
        source: "/pages/mis-pedidos.html",
        destination: "/mis-pedidos",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
