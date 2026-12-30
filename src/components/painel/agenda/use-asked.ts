import { useEffect, useEffectEvent } from "react";
import { useSearchParams } from "next/navigation";

/**
 * O endereço pediu a folha Nova aberta (?novo=1, com &paciente= ou não): avisa uma vez por pedido. Quem chama tira o
 * pedido do endereço, e tocar de novo em Criar avisa de novo. Pelo endereço, e não por uma prop: a página já visitada
 * volta do cache com a mesma prop.
 */
export function useAsked(open: (clientId: string | null) => void) {
  const query = useSearchParams();
  const asked = query.get("novo") === "1";
  const run = useEffectEvent(() => open(query.get("paciente")));
  useEffect(() => {
    if (!asked) return;
    // no primeiro efeito da página o Next ainda não escuta o histórico
    const id = setTimeout(run, 0);
    return () => clearTimeout(id);
  }, [asked]);
}
