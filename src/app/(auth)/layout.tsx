import type { Viewport } from "next";
import { ForgetSavedPages } from "@/components/pwa/forget-saved-pages";

/**
 * Entrar, cadastrar e senha, no vermelho da abertura do app. Cada página escolhe a
 * moldura em ./auth-shell: AuthWelcome (botões empilhados sob as etiquetas do logo)
 * ou AuthSheet (folha branca com o formulário).
 */
export const viewport: Viewport = { themeColor: "#EB3B25" };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className="theme-light min-h-dvh bg-brand">{children}<ForgetSavedPages /></div>;
}
