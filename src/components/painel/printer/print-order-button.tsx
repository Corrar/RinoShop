"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import type { BoardOrder } from "@/lib/orders";
import { orderNumber } from "@/lib/constants";
import { toast } from "@/components/ui/toast";
import { usePrinter } from "./device";
import { printOrder } from "./state";

const CLS = "inline-flex h-11 items-center gap-1.5 rounded-full border-[1.5px] border-ink px-4 text-[14px] font-semibold text-ink transition-colors hover:bg-sunken/60 disabled:opacity-50";

/** Com impressora conectada neste aparelho, sai direto nela; sem, abre a comanda para imprimir pelo sistema */
export function PrintOrderButton({
  o,
  slug,
  storeName,
  service,
  logoUrl,
  cnpj,
  href,
}: {
  o: BoardOrder;
  slug: string;
  storeName: string;
  service: boolean;
  logoUrl?: string | null;
  cnpj?: string | null;
  href: string;
}) {
  const { state, alone } = usePrinter();
  const [busy, setBusy] = useState(false);
  // em outra aba: o quadro (e a impressão automática) continua aberto nesta
  const system = { href, label: "Imprimir pelo sistema", newTab: true };
  if (state === "none")
    return (
      <a href={href} target="_blank" rel="noopener" className={CLS}>
        <Printer className="size-4" /> Imprimir
      </a>
    );
  return (
    <button
      type="button"
      disabled={busy}
      className={CLS}
      onClick={async () => {
        setBusy(true);
        try {
          const printed = await printOrder(slug, o, { name: storeName, service, logoUrl, cnpj });
          if (printed) toast.success(alone ? `Pedido ${orderNumber(o.number)} enviado para a impressora.` : `Pedido ${orderNumber(o.number)} aberto na janela de impressão.`);
          else toast("Nenhuma via escolhida em Impressora serve para este pedido.", "error", system);
        } catch (e) {
          toast(e instanceof Error ? e.message : "Não deu para imprimir.", "error", system);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Printer className="size-4" /> {busy ? "Imprimindo…" : "Imprimir"}
    </button>
  );
}
