import { lastReturn, RETURN_CHOICES } from "@/lib/nutrition/form";
import { packOf, type PackStore } from "@/lib/trade-packs";

type Decision = Parameters<typeof lastReturn>;

/** O prazo que já vem marcado: o último dela para a pessoa; sem nenhuma escolha antes, o costume da profissão */
export function firstBack(store: PackStore, client: Decision[0], records: Decision[1]): string {
  const last = lastReturn(client, records);
  // "Não" também é escolha: só quem nunca decidiu recebe a sugestão
  if (last !== "0" || records.some((r) => !r.data.voidedAt && r.data.back)) return last;
  const usual = String(packOf(store)?.services[0]?.returnDays ?? "");
  return RETURN_CHOICES.find((n) => n === usual) ?? last;
}
