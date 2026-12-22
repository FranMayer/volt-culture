import type { Metadata } from "next";

export const metadata: Metadata = { title: "VOLT | Página no encontrada" };

// También la ven los productos dados de baja (notFound() en producto/[slug]).
export default function NotFound() {
  return (
    <main id="main-content" className="result-page">
      <div className="result-box">
        <p className="result-code">404</p>
        <h1 className="result-heading">Fuera de pista</h1>
        <p className="result-body">
          Esta página no existe o el producto ya no está publicado. Lo que está disponible lo
          encontrás en la tienda.
        </p>
        <div className="result-actions">
          <a href="/catalogo" className="btn-result-primary">
            Ver tienda
          </a>
          <a href="/" className="btn-result-ghost">
            Ir al inicio
          </a>
        </div>
      </div>
    </main>
  );
}
