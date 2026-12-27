import "server-only";
import { db } from "@/lib/db";
import type { Tx } from "../types";
import type { Why } from "./decide";

/**
 * Com quem está cada cadastro que espera conferência: com o agente ou com uma pessoa. Não há tabela própria: tudo
 * sai dos registros (CourierEvent), presos ao envio pelo instante dele (`submittedAt`). Mandou outra coisa, o
 * instante muda e a conta começa de novo.
 *
 * AUTO_START: uma tentativa começou · AUTO_FAIL: ela falhou · AUTO_PERSON: agora é com uma pessoa, e por quê.
 */

/** liga com a chave da Anthropic; COURIER_CHECK_AI=0 desliga só esta conferência. Desligada, tudo vai para uma pessoa */
export const checkerOn = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim()) && process.env.COURIER_CHECK_AI !== "0";

export const MAX_TRIES = 3;
/** maior do que o tempo de uma função inteira: passou disto, a tentativa morreu no meio */
const STALE_MS = 6 * 60_000;
/** entre a falha e a próxima tentativa; e entre o envio e a primeira, se o segundo plano se perdeu */
const RETRY_MS = 5 * 60_000;
/** ninguém fica com o agente além disto, mesmo com o cron parado: sobra tempo para uma pessoa responder no prazo */
const LATE_MS = 30 * 3_600_000;

/** pedidos de uma pessoa no lugar do agente: valem até alguém aprovar */
const ASKED = ["REOPENED", "PERSON_ASKED", "CHECK_UNDONE"];
/** o que `held` precisa ver */
const HOLDS = ["AUTO_PERSON", "CHECK", ...ASKED];

/** `noted`: já há registro (e aviso ao dono do Vitraa) de que este envio é com uma pessoa */
export type Turn = { by: "PERSON"; why: Why | null; noted: boolean } | { by: "AGENT"; tries: number; running: boolean; nextAt: number };
type Waiting = { id: string; isTest: boolean; submittedAt: Date | null };
type Data = { sent?: string; why?: Why; action?: string; origin?: string; first?: boolean };

const dataOf = (e: { data: unknown }) => (e.data ?? {}) as Data;

/** Sinal de documento montado, ou texto na imagem dando ordens. Trocar o arquivo não apaga a suspeita */
const suspicion = (e: { kind: string; data: unknown }) => e.kind === "AUTO_PERSON" && ["TAMPER", "ORDERS"].includes(dataOf(e).why ?? "");

/** Por que só uma pessoa confere, até alguém aprovar: pediram gente (REVIEW), ou um envio de antes ficou sob suspeita (SUSPECT). null = pode ser o agente. `events`: do mais novo ao mais antigo */
const held = (events: { kind: string; data: unknown }[]): Extract<Why, "REVIEW" | "SUSPECT"> | null => {
  const last = events.find((e) => ASKED.includes(e.kind) || suspicion(e) || (e.kind === "CHECK" && dataOf(e).action === "APPROVE"));
  return !last || last.kind === "CHECK" ? null : last.kind === "AUTO_PERSON" ? "SUSPECT" : "REVIEW";
};

export async function turnsOf(list: Waiting[], now: Date, client: Tx = db): Promise<Map<string, Turn>> {
  const waiting = list.filter((p) => p.submittedAt);
  const events = waiting.length
    ? await client.courierEvent.findMany({
        where: { profileId: { in: waiting.map((p) => p.id) }, kind: { in: ["AUTO_START", "AUTO_FAIL", "AUTO_PERSON", "CHECK", ...ASKED] } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { profileId: true, kind: true, data: true, createdAt: true },
      })
    : [];
  return new Map(
    waiting.map((p): [string, Turn] => {
      const mine = events.filter((e) => e.profileId === p.id);
      const at = p.submittedAt!.toISOString();
      const these = mine.filter((e) => e.kind.startsWith("AUTO_") && dataOf(e).sent === at);
      const person = these.find((e) => e.kind === "AUTO_PERSON");
      if (person) return [p.id, { by: "PERSON", why: dataOf(person).why ?? null, noted: true }];
      const toPerson = (why: Why | null): [string, Turn] => [p.id, { by: "PERSON", why, noted: false }];
      // cadastro de teste nunca chama o modelo
      if (p.isTest) return toPerson(null);
      const why = held(mine);
      if (why) return toPerson(why);
      if (!checkerOn()) return toPerson("NO_KEY");
      const starts = these.filter((e) => e.kind === "AUTO_START");
      const running = these[0]?.kind === "AUTO_START" && now.getTime() - starts[0].createdAt.getTime() < STALE_MS;
      if (!running && (starts.length >= MAX_TRIES || now.getTime() - p.submittedAt!.getTime() > LATE_MS)) return toPerson("FAILED");
      const last = Math.max(p.submittedAt!.getTime(), ...these.map((e) => e.createdAt.getTime()));
      return [p.id, { by: "AGENT", tries: starts.length, running, nextAt: last + RETRY_MS }];
    }),
  );
}
export const turnOf = async (p: Waiting, now: Date, client?: Tx): Promise<Turn | null> => (await turnsOf([p], now, client)).get(p.id) ?? null;

/** Quantas vezes o agente já pediu correção desde a última aprovação ou reabertura */
export async function autoFixes(profileId: string, client: Tx = db): Promise<number> {
  const events = await client.courierEvent.findMany({ where: { profileId, kind: { in: ["CHECK", ...ASKED] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { kind: true, data: true } });
  const end = events.findIndex((e) => e.kind !== "CHECK" || dataOf(e).action === "APPROVE");
  return (end < 0 ? events : events.slice(0, end)).filter((e) => dataOf(e).origin === "AGENT" && dataOf(e).action === "FIX").length;
}

/** A última resposta foi do agente, não foi um "sim", e a pessoa ainda não pediu gente: mostra "Quero que uma pessoa confira" */
export async function canAskPerson(profileId: string, client: Tx = db): Promise<boolean> {
  const events = await client.courierEvent.findMany({ where: { profileId, kind: { in: HOLDS } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { kind: true, data: true } });
  const last = held(events) ? undefined : events.find((e) => e.kind !== "AUTO_PERSON");
  return last?.kind === "CHECK" && dataOf(last).origin === "AGENT" && dataOf(last).action === "FIX";
}

/** O próximo envio já é de uma pessoa, a pedido ou por suspeita: o agente não vai ler */
export async function byPerson(profileId: string, client: Tx = db): Promise<boolean> {
  return held(await client.courierEvent.findMany({ where: { profileId, kind: { in: HOLDS } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { kind: true, data: true } })) !== null;
}

/** O agente viu sinal de documento montado e nenhuma pessoa decidiu nada depois (purge.ts, quando ele apaga a conta) */
export async function underSuspicion(profileId: string, client: Tx = db): Promise<boolean> {
  const events = await client.courierEvent.findMany({ where: { profileId, kind: { in: [...HOLDS, "REJECTED"] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { kind: true, data: true } });
  const last = events.find((e) => suspicion(e) || (e.kind !== "AUTO_PERSON" && e.kind !== "PERSON_ASKED" && dataOf(e).origin !== "AGENT"));
  return last?.kind === "AUTO_PERSON";
}

/** Quem pôs esta pessoa na rede foi o agente? Mudança conferida depois não conta */
export async function approvedByAgent(profileId: string, client: Tx = db): Promise<boolean> {
  const list = await client.courierEvent.findMany({ where: { profileId, kind: "CHECK" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { data: true } });
  const entry = list.map(dataOf).find((d) => d.action === "APPROVE" && d.first);
  return entry?.origin === "AGENT";
}
