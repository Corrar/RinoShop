import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { default: "Equipe", template: "%s · Equipe Vitraa" },
  robots: { index: false },
  // o convite leva o segredo no endereço: não vai para outros sites
  referrer: "same-origin",
};

/** Página de quem trabalha na loja (atendente e entregador). O painel do dono continua em /painel. */
export default function EquipeLayout({ children }: LayoutProps<"/equipe">) {
  return <main className="mx-auto w-full max-w-[1180px] px-4 pb-[calc(3rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))] sm:px-6">{children}</main>;
}
