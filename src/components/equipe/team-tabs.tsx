import { Segmented } from "@/components/painel/surface";

export function TeamTabs({ slug, active, newCount, newQuotes }: { slug: string; active: "pedidos" | "orcamentos" | "produtos" | null; newCount: number; newQuotes: number }) {
  return (
    <Segmented
      label="Área da equipe"
      className="mb-5 sm:w-[440px]"
      fill
      items={[
        { label: "Pedidos", href: `/equipe/${slug}`, active: active === "pedidos", count: newCount, alert: true },
        { label: "Orçamentos", href: `/equipe/${slug}/orcamentos`, active: active === "orcamentos", count: newQuotes, alert: true },
        { label: "Produtos", href: `/equipe/${slug}/produtos`, active: active === "produtos" },
      ]}
    />
  );
}
