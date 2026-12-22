import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { Teko, DM_Mono } from "next/font/google";
import { siteUrl } from "@/lib/seo";

// Cascade order replicates legacy exactly (see legacy/pages/catalogo.html):
// theme vars first (so aliases are available to what follows) -> bootstrap
// replacement (bs-shim, in the slot the old Bootstrap <link> occupied) ->
// style.css -> mediaquery.css -> volt-ds.css.
import "./styles/theme.css";
import "./styles/bs-shim.css";
import "./styles/style.css";
import "./styles/mediaquery.css";
import "./styles/volt-ds.css";
import "./styles/offcanvas.css";
import "./styles/modal.css";
import "./styles/checkout.css";
import "./styles/order-result.css";
import "./styles/mis-pedidos.css";
import "./styles/refresh.css";

import SiteChrome from "@/components/layout/SiteChrome";
import { CartOffcanvasProvider } from "@/components/layout/CartOffcanvasContext";
import { AuthProvider } from "@/components/auth/AuthProvider";
import { CheckoutProvider } from "@/components/checkout/CheckoutContext";

// Self-hosted, no external font CDN (replaces the old Google Fonts <link>
// and eliminates fonts.googleapis.com/fonts.gstatic.com from the CSP).
// The literal family names below ("Teko", "DM Mono") match what the ported
// CSS (theme.css alias chain -> style.css/volt-ds.css) already references
// via --font-heading/--font-ds-display/--font-ds-mono, so next/font's
// injected @font-face resolves those `font-family` declarations without
// touching a single line of the ported CSS.
const teko = Teko({
  weight: "700",
  subsets: ["latin"],
  variable: "--font-teko",
  display: "swap",
});

const dmMono = DM_Mono({
  weight: ["400", "500"],
  subsets: ["latin"],
  variable: "--font-dm-mono",
  display: "swap",
});

// "Glacial Indifference" is self-hosted via verbatim @font-face rules
// ported inside style.css/volt-ds.css (pointing at these .otf files) — no
// next/font registration needed here since nothing consumes a CSS var for
// it; registering it too would just duplicate the font download.
export const metadata: Metadata = {
  // Resuelve a absoluto todo path relativo de OG/canonical (Next tira un
  // warning en build y emite og:image relativo —que ningún crawler resuelve—
  // sin esto).
  metadataBase: new URL(siteUrl()),
  title: "VOLT Culture",
  // twitter:card/site se declaran una sola vez acá y se heredan a todas las
  // rutas: Next autocompleta twitter:title/description/image desde el
  // openGraph de cada página cuando no están seteados explícitamente
  // (resolve-metadata.js, autoFillProps). En producto/[slug], que emite sus
  // og:* a mano, X cae al og:image del producto por la misma regla.
  twitter: {
    card: "summary_large_image",
    site: "@voltculturecba",
  },
  // DEF-010: el favicon era `/images-brand/Isotipo color.png` — 800x800 con
  // el isotipo ocupando apenas el 30% central sobre transparente, así que a
  // 16px quedaba un manchón mínimo y sin contraste contra la barra de
  // pestañas. Ahora lo sirve `app/icon.png` (convención de archivo del App
  // Router: inyecta el <link rel="icon"> con hash de cache-busting), un
  // recorte al bounding box del isotipo sobre blanco — legible tanto en
  // pestañas claras como oscuras. Un `icons` explícito acá pisaría esa
  // convención, por eso se saca.
  //
  // Por la misma convención, app/apple-icon.png (180x180, derivado de
  // icon.png) emite el <link rel="apple-touch-icon"> del "Agregar a pantalla
  // de inicio" de iOS, y app/opengraph-image.png sirve la imagen de preview
  // social (ver lib/seo.ts).
};

// theme-color pinta la barra del navegador en mobile con el negro de la
// marca. En Next 15 va en el export `viewport`, no en `metadata`.
export const viewport: Viewport = {
  themeColor: "#000000",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="es"
      className={`${teko.variable} ${dmMono.variable}`}
    >
      <body>
        {/* Init de GA4 como <script> normal (sincrónico) y no next/script
            afterInteractive: así `gtag` y el `config` existen antes de que
            corra cualquier efecto de React (un evento disparado antes del
            config se pierde). `ga-disable-<ID>` es el mecanismo nativo de GA
            para no enviar: se activa fuera de producción y en navegadores
            automatizados; el dataLayer se llena igual (testeable). */}
        <script
          dangerouslySetInnerHTML={{
            __html: String.raw`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
if (!/^(www\.)?voltculture\.com\.ar$/.test(location.hostname) || navigator.webdriver) window['ga-disable-G-V8T1VZYLVB'] = true;
gtag('js', new Date());
gtag('config', 'G-V8T1VZYLVB');`,
          }}
        />
        {/* GA4 — ported from legacy/index.html's inline gtag snippet (also
            present, identically, on every other legacy page's <head>).
            afterInteractive: loads after hydration, doesn't block first
            paint. Fires a page_view on load same as the inline `gtag('js',
            ...); gtag('config', ...)` pair did; SPA route-change page_view
            tracking (e.g. a usePathname() effect calling gtag('event',
            'page_view', ...)) is a nice-to-have not present in the legacy
            site either (it had no client router) — left as a future
            enhancement, not required for parity. */}
        <Script src="https://www.googletagmanager.com/gtag/js?id=G-V8T1VZYLVB" strategy="afterInteractive" />
        <AuthProvider>
          <CartOffcanvasProvider>
            <CheckoutProvider>
              <SiteChrome>{children}</SiteChrome>
            </CheckoutProvider>
          </CartOffcanvasProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
