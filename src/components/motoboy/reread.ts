import type { ActionResult } from "@/components/painel/action-state";
import type { DealView } from "@/lib/courier/deal-view";

/** Recusado porque o que estava na tela mudou: a marca "Li o contrato" sai, e a pessoa lê de novo */
export const readAgain = (r: ActionResult | null): boolean => r?.ok === false && (r.data?.code === "STALE" || r.data?.stale === true);

/** O que acontece quando o motoboy aceita. `closes` vem de contractView */
export const acceptAfter = (kind: DealView["kind"], closes: boolean): string =>
  kind !== "INVITE" ? "Ao aceitar, a loja confirma e fecha." : closes ? "Ao aceitar, o combinado fecha. Você tem 15 minutos para desfazer." : "Ao aceitar, falta a loja confirmar para fechar.";
