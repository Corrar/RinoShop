import { CONSULT, monthlyKit, type VisitWord } from "./monthly";
import { servicePack } from "./trade-fill";
import type { PackStore } from "./trade-packs";

/** "consulta", "corte", "sessão": como esta loja chama cada vez do serviço por mês */
export const visitWordOf = (store: PackStore): VisitWord => monthlyKit(servicePack(store)?.id)?.word ?? CONSULT;
