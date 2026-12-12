"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/report-error";

/** Último recurso: erro no layout raiz. Sem CSS global aqui — estilos inline. */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => reportClientError(error), [error]);
  const digest = error instanceof Error && "digest" in error ? String((error as { digest?: string }).digest ?? "") : "";
  return (
    <html lang="pt-BR">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "grid",
          placeItems: "center",
          fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif",
          background: "#fff",
          color: "#3E3E3E",
        }}
      >
        <title>Algo deu errado · PedeRino</title>
        <div role="alert" style={{ maxWidth: 380, padding: 24, textAlign: "center" }}>
          <div style={{ fontSize: 56 }} aria-hidden>
            🛵
          </div>
          <h1 style={{ fontSize: 20, margin: "12px 0 6px", color: "#1F1F1F" }}>Ops, algo deu errado</h1>
          <p style={{ fontSize: 14, lineHeight: 1.5, margin: 0 }}>Tente de novo em instantes.</p>
          <div style={{ marginTop: 20, display: "flex", gap: 8, justifyContent: "center" }}>
            <button
              type="button"
              onClick={() => retry()}
              style={{
                height: 44,
                padding: "0 20px",
                border: 0,
                borderRadius: 8,
                background: "#C8371F",
                color: "#fff",
                fontWeight: 600,
                fontSize: 14,
                cursor: "pointer",
              }}
            >
              Tentar de novo
            </button>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- o roteador pode estar quebrado aqui */}
            <a
              href="/"
              style={{ height: 44, padding: "0 20px", display: "inline-flex", alignItems: "center", color: "#C8371F", fontWeight: 600, fontSize: 14, textDecoration: "none" }}
            >
              Início
            </a>
          </div>
          {digest && <p style={{ marginTop: 16, fontSize: 11.5, color: "#999" }}>Código do erro: {digest}</p>}
        </div>
      </body>
    </html>
  );
}
