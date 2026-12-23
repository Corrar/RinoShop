"use client";

import { Link2 } from "lucide-react";
import { copyText } from "@/components/site/copy-code-button";
import { toast } from "@/components/ui/toast";
import { buttonClass } from "@/components/ui/button";

/** Link que abre um item (trabalho ou veículo) direto na página da loja: manda no WhatsApp ou copia */
export function PortfolioShareButton({ slug, id, title, param = "trabalho" }: { slug: string; id: string; title: string; param?: "trabalho" | "veiculo" }) {
  async function share() {
    const url = `${window.location.origin}/loja/${slug}?${param}=${encodeURIComponent(id)}`;
    if (navigator.share) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        if ((e as Error)?.name === "AbortError") return;
      }
    }
    if (await copyText(url)) toast.success("Link copiado. Cole no WhatsApp ou no Instagram.");
    else toast.error("Não deu para copiar o link.");
  }
  return (
    <button type="button" onClick={() => void share()} className={buttonClass("ghost", "sm")} title={`Compartilhar ${title}`} aria-label={`Compartilhar ${title}`}>
      <Link2 />
    </button>
  );
}
