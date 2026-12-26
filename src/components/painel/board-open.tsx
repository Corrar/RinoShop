import Link from "next/link";
import { OPEN_ORDER_STATUS, orderNumber } from "@/lib/constants";

/**
 * Pedido do aviso ou do e-mail (?pedido=…) que não veio na lista do quadro: saiu dela ("left") ou não existe
 * nesta loja ("missing"). Em aberto, ele acabou de chegar e a próxima consulta traz.
 */
export function openNotice({ inList, found }: { inList: boolean; found: { status: string } | null }): "left" | "missing" | null {
  if (inList) return null;
  if (!found) return "missing";
  return (OPEN_ORDER_STATUS as readonly string[]).includes(found.status) ? null : "left";
}

/** `history`: o dono tem o Histórico; a página da equipe não */
export function OpenNotice({ kind, number, history }: { kind: "left" | "missing"; number: number | null; history: boolean }) {
  return (
    <p role="status" className="rounded-[20px] bg-card px-4 py-3.5 text-[14.5px] leading-snug text-fg ring-1 ring-line">
      {kind === "missing" ? "Pedido não encontrado." : `O pedido ${orderNumber(number)} já saiu do quadro.`}
      {kind === "left" && history && (
        <>
          {" "}
          <Link href={`/painel/pedidos/historico?q=${number ?? ""}`} className="font-semibold text-ink underline underline-offset-2">
            Ver no Histórico
          </Link>
        </>
      )}
    </p>
  );
}

/** Título da aba ao sair do quadro: só volta ao de base se ainda é o que o quadro escreveu (a tela nova já pode ter posto o dela) */
export const titleOnLeave = (current: string, mine: string, base: string) => (current === mine ? base : current);
