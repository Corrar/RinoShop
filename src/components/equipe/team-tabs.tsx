import { Segmented } from "@/components/painel/surface";

export function TeamTabs({ slug, active, newCount }: { slug: string; active: "pedidos" | "produtos"; newCount: number }) {
  return (
    <Segmented
      label="Área da equipe"
      className="mb-5 sm:w-[320px]"
      fill
      items={[
        { label: "Pedidos", href: `/equipe/${slug}`, active: active === "pedidos", count: newCount, alert: true },
        { label: "Produtos", href: `/equipe/${slug}/produtos`, active: active === "produtos" },
      ]}
    />
  );
}
