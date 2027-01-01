import { useEffect, useEffectEvent } from "react";
import { useSearchParams } from "next/navigation";

/**
 * O endereço pediu uma folha aberta: a Nova (?novo=1, com &paciente= ou não) ou a de mudar o dia de uma consulta
 * (?abrir=, do Remarcar do Início). Avisa uma vez por pedido. Quem chama tira o pedido do endereço, e tocar de novo
 * avisa de novo. Pelo endereço, e não por uma prop: a página já visitada volta do cache com a mesma prop.
 */
export function useAsked(open: (clientId: string | null) => void, move?: (visitId: string) => void) {
  const query = useSearchParams();
  const visit = query.get("abrir");
  const asked = query.get("novo") === "1" ? "novo" : move && visit ? visit : null;
  const run = useEffectEvent(() => (asked === "novo" ? open(query.get("paciente")) : move?.(asked!)));
  useEffect(() => {
    if (!asked) return;
    // no primeiro efeito da página o Next ainda não escuta o histórico
    const id = setTimeout(run, 0);
    return () => clearTimeout(id);
  }, [asked]);
}
