import { Segmented } from "@/components/painel/surface";

export function TeamTabs({ slug, active, newCount, newQuotes, enrollments, area }: { slug: string; active: "pedidos" | "orcamentos" | "matriculas" | "produtos" | null; newCount: number; newQuotes: number; /** null = loja sem curso, sem a aba */ enrollments: number | null; /** o nome da área de itens nesta loja (itemsTitle) */ area: string }) {
  return (
    <Segmented
      label="Área da equipe"
      className={enrollments === null ? "mb-5 sm:w-[440px]" : "mb-5 sm:w-[560px]"}
      fill
      items={[
        { label: "Pedidos", href: `/equipe/${slug}`, active: active === "pedidos", count: newCount, alert: true },
        { label: "Orçamentos", href: `/equipe/${slug}/orcamentos`, active: active === "orcamentos", count: newQuotes, alert: true },
        ...(enrollments === null ? [] : [{ label: "Matrículas", href: `/equipe/${slug}/matriculas`, active: active === "matriculas", count: enrollments, alert: true }]),
        { label: area, href: `/equipe/${slug}/produtos`, active: active === "produtos" },
      ]}
    />
  );
}
