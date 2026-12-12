import { ViewTransition } from "react";

/**
 * Remonta a cada navegação entre páginas do site. Com View Transitions (Chrome,
 * Safari recente) a página que sai some na hora e a nova sobe de leve; sem suporte,
 * a troca é direta. Movimento reduzido zera a animação (globals.css).
 */
export default function SiteTemplate({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition enter="page-enter" exit="page-exit" default="none">
      <div>{children}</div>
    </ViewTransition>
  );
}
