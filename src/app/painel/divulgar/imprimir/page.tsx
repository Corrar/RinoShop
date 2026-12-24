import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { KIT_PIECES } from "@/lib/promo-kit";
import { getKitCard } from "@/lib/queries/kit-card";
import { BackLink } from "@/components/ui/back-link";
import { PrintPoster } from "@/components/painel/print-poster";

export const metadata: Metadata = { title: "Imprimir cartaz" };

/** Um cartaz do kit na folha inteira (?peca=avaliacao), já abrindo a janela de impressão */
export default async function PrintKitPage({ searchParams }: PageProps<"/painel/divulgar/imprimir">) {
  const { store } = await requireMerchant();
  const { peca } = await searchParams;
  const piece = KIT_PIECES.find((p) => p.id === peca && p.id !== "status");
  if (!piece || (piece.id === "fidelidade" && !(await getKitCard(store)))) notFound();
  return (
    <div className="grid justify-items-center gap-4">
      {/* só nesta página: folha A4 inteira, sem margem e sem o resto do painel */}
      <style>{`@media print { @page { size: A4 portrait; margin: 0 } html, body { height: 296mm; overflow: hidden } }`}</style>
      <PrintPoster src={`/api/painel/kit/${piece.id}`} downloadHref={`/api/painel/kit/${piece.id}?baixar=1`} alt={`${piece.label} de ${store.name}`} width={piece.width} height={piece.height} />
      <BackLink href="/painel/divulgar" className="inline-flex min-h-11 items-center text-[14px] font-medium text-fg-2 underline underline-offset-2">
        Voltar para Divulgar
      </BackLink>
    </div>
  );
}
