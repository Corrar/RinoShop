import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireMerchant } from "@/lib/auth";
import { KIT_PIECES } from "@/lib/promo-kit";
import { getKitCard } from "@/lib/queries/kit-card";
import { BackLink } from "@/components/ui/back-link";
import { PrintPoster } from "@/components/painel/print-poster";

export const metadata: Metadata = { title: "Imprimir cartaz" };

const PRINT_CSS = `@media print {
  @page { size: A4 portrait; margin: 0 }
  body *:not(:has(.print-poster)):not(.print-poster) { display: none !important }
  body, body *:has(.print-poster) { display: block !important; position: static !important; margin: 0 !important; padding: 0 !important; min-height: 0 !important; transform: none !important }
}`;

/** Um cartaz do kit na folha inteira (?peca=avaliacao), já abrindo a janela de impressão */
export default async function PrintKitPage({ searchParams }: PageProps<"/painel/divulgar/imprimir">) {
  const { store } = await requireMerchant();
  const { peca } = await searchParams;
  const piece = KIT_PIECES.find((p) => p.id === peca && p.id !== "status");
  if (!piece || (piece.id === "fidelidade" && !(await getKitCard(store)))) notFound();
  // ?v= muda com o código do QR: trocou o código, o navegador não reaproveita o cartaz antigo
  return (
    <div className="grid justify-items-center gap-4">
      {/* só nesta página: folha A4 inteira, sem margem; o resto do painel sai do papel (senão vira uma 2ª folha) */}
      <style>{PRINT_CSS}</style>
      <PrintPoster src={`/api/painel/kit/${piece.id}?v=${store.reviewCode?.slice(0, 3) ?? 0}`} downloadHref={`/api/painel/kit/${piece.id}?baixar=1`} alt={`${piece.label} de ${store.name}`} width={piece.width} height={piece.height} />
      <BackLink href="/painel/divulgar" className="inline-flex min-h-11 items-center text-[14px] font-medium text-fg-2 underline underline-offset-2">
        Voltar para Divulgar
      </BackLink>
    </div>
  );
}
