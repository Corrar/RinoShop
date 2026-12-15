import type { Viewport } from "next";

/**
 * Entrar, cadastrar e senha: telas escuras de boas-vindas (como os apps de iPhone).
 * Cada página escolhe a moldura em ./auth-shell: AuthWelcome (botões empilhados sobre o
 * horizonte) ou AuthSheet (folha branca com o formulário).
 */
export const viewport: Viewport = { themeColor: "#121211" };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className="min-h-dvh bg-ink">{children}</div>;
}
