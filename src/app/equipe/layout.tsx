import type { Metadata } from "next";
import { DeviceAccount } from "@/components/site/cart/customer-seed";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: { default: "Equipe", template: "%s · Equipe Vitraa" },
  robots: { index: false },
  // o convite leva o segredo no endereço: não vai para outros sites
  referrer: "same-origin",
};

/** Página de quem trabalha na loja (atendente e entregador). O painel do dono continua em /painel. */
export default async function EquipeLayout({ children }: LayoutProps<"/equipe">) {
  const user = await getCurrentUser();
  return (
    <main className="mx-auto w-full max-w-[1180px] px-4 pb-[calc(3rem+env(safe-area-inset-bottom))] pt-[calc(1rem+env(safe-area-inset-top))] sm:px-6">
      <DeviceAccount user={user && { id: user.id, name: user.name, phone: user.phone }} />
      {children}
    </main>
  );
}
