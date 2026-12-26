"use client";

import { useEffect, useState, type ReactNode } from "react";

/** já abriu a primeira página? Ela vem pronta do servidor e não pode piscar */
let opened = false;

/**
 * Entrada de cada página do site: só esmaece, e só dentro do conteúdo. Com View Transitions o navegador
 * desenhava a página nova por cima de tudo o que é fixo (barra de abas, topo) enquanto ela entrava, e a
 * busca da página anterior aparecia por trás como um fantasma.
 */
export function PageEnter({ children }: { children: ReactNode }) {
  const [animate] = useState(() => opened);
  useEffect(() => {
    opened = true;
  }, []);
  return <div className={animate ? "page-swap" : undefined}>{children}</div>;
}
