import "server-only";
import { after } from "next/server";
import { db } from "@/lib/db";
import { rateLimit } from "@/lib/rate-limit";
import { verificationEnabled, verificationRunning, verifyStore } from "./run";
import { keyFieldsChanged, liveRecheckNeeded, type KeyFields } from "./when";

/** no máximo algumas novas conferências por loja: depois disso, só o admin decide */
const MAX_EDIT_CHECKS = 5;

/**
 * A loja mudou o que a verificação confere (na tela Minha loja ou pelo Assistente): confere de novo, depois da resposta.
 * Em análise, a mudança pede outra conferência (ex.: colocou o Instagram ou trocou a foto que o agente estranhou). No
 * ar, no máximo 2 por dia: a loja segue no ar e, se o agente estranhar, o admin é chamado (run.ts).
 * Conferência já rodando: ela mesma percebe a mudança, não decide nada e o cron refaz, sem gastar a cota.
 */
export async function recheckStore(store: KeyFields & { id: string; status: string }, next: KeyFields): Promise<void> {
  if (!verificationEnabled()) return;
  if (store.status === "PENDING") {
    if (!keyFieldsChanged(store, next)) return;
    const [running, edits] = await Promise.all([verificationRunning(store.id), db.storeVerification.count({ where: { storeId: store.id, trigger: "edit" } })]);
    if (running || edits >= MAX_EDIT_CHECKS || !(await rateLimit(`verify:edit:${store.id}`, 3, 60 * 60)).ok) return;
  } else {
    if (store.status !== "ACTIVE" || !liveRecheckNeeded(store, next)) return;
    if ((await verificationRunning(store.id)) || !(await rateLimit(`verify:live:${store.id}`, 2, 24 * 60 * 60)).ok) return;
  }
  const { id } = store;
  after(() => verifyStore(id, { trigger: "edit" }).then(() => undefined));
}
