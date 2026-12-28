import "server-only";
import { db } from "@/lib/db";
import type { Tx } from "../types";
import type { Bar, Why } from "./decide";

/**
 * Com quem está cada cadastro que espera conferência: com o agente ou com uma pessoa. Não há tabela própria: tudo
 * sai dos registros (CourierEvent), presos ao envio pelo instante dele (`submittedAt`). Mandou outra coisa, o
 * instante muda e a conta começa de novo.
 *
 * AUTO_START: uma tentativa começou · AUTO_FAIL: ela falhou · AUTO_WAIT: ela nem leu, o limite do dia do site acabou ·
 * AUTO_PERSON: agora é com uma pessoa, e por quê.
 */

/** liga com a chave da Anthropic; COURIER_CHECK_AI=0 desliga só esta conferência. Desligada, tudo vai para uma pessoa */
export const checkerOn = () => Boolean(process.env.ANTHROPIC_API_KEY?.trim()) && process.env.COURIER_CHECK_AI !== "0";

export const MAX_TRIES = 3;
/** maior do que o tempo de uma função inteira: passou disto, a tentativa morreu no meio */
const STALE_MS = 6 * 60_000;
/** entre a falha e a próxima tentativa; e entre o envio e a primeira, se o segundo plano se perdeu */
const RETRY_MS = 5 * 60_000;
/** depois do limite do dia do site: ele demora a voltar, e tentar a cada poucos minutos só encheria o histórico */
const FULL_MS = 3_600_000;
/** ninguém fica com o agente além disto, mesmo com o cron parado: sobra tempo para uma pessoa responder no prazo */
const LATE_MS = 30 * 3_600_000;

/** pedidos de uma pessoa no lugar do agente: valem até alguém aprovar */
const ASKED = ["REOPENED", "PERSON_ASKED", "CHECK_UNDONE"];
/** o que `held` precisa ver */
const HOLDS = ["AUTO_PERSON", "CHECK", "TYPED", ...ASKED];

/** `noted`: já há registro (e aviso ao dono do Vitraa) de que este envio é com uma pessoa */
export type Turn = { by: "PERSON"; why: Why | null; noted: boolean } | { by: "AGENT"; tries: number; running: boolean; /** parou no limite do dia */ waited: boolean; nextAt: number };
type Waiting = { id: string; isTest: boolean; submittedAt: Date | null };
type Data = { sent?: string; why?: Why; action?: string; origin?: string; first?: boolean; bar?: Bar; who?: boolean };

const dataOf = (e: { data: unknown }) => (e.data ?? {}) as Data;

/** Sinal de documento montado, ou texto na imagem dando ordens. Trocar o arquivo não apaga a suspeita */
const suspicion = (e: { kind: string; data: unknown }) => e.kind === "AUTO_PERSON" && ["TAMPER", "ORDERS"].includes(dataOf(e).why ?? "");

/** Por que só uma pessoa confere, até alguém aprovar: pediram gente (REVIEW), ou um envio de antes ficou sob suspeita (SUSPECT), ou a CNH de um envio de antes não passava pela lei e agora pode ser a de outra pessoa (BARRED). null = pode ser o agente. `events`: do mais novo ao mais antigo */
const held = (events: { kind: string; data: unknown }[]): Extract<Why, "REVIEW" | "SUSPECT" | "BARRED"> | null => {
  const last = events.find((e) => ASKED.includes(e.kind) || suspicion(e) || (e.kind === "CHECK" && dataOf(e).action === "APPROVE"));
  if (last && last.kind !== "CHECK") return last.kind === "AUTO_PERSON" ? "SUSPECT" : "REVIEW";
  return barred(last ? events.slice(0, events.indexOf(last)) : events) ? "BARRED" : null;
};
/** Vencida, sem EAR ou sem categoria A: a CNH nova da mesma pessoa segue automática, até mudar o CPF ou o nascimento. As outras barreiras seguram sempre */
const barred = (events: { kind: string; data: unknown }[]): boolean => {
  if (events.some((e) => ["AGE", "TIME", "WHO"].includes(dataOf(e).bar ?? ""))) return true;
  const doc = events.findLastIndex((e) => dataOf(e).bar === "DOC");
  return events.slice(0, Math.max(0, doc)).some((e) => e.kind === "TYPED" && dataOf(e).who);
};

export async function turnsOf(list: Waiting[], now: Date, client: Tx = db): Promise<Map<string, Turn>> {
  const waiting = list.filter((p) => p.submittedAt);
  const events = waiting.length
    ? await client.courierEvent.findMany({
        where: { profileId: { in: waiting.map((p) => p.id) }, kind: { in: ["AUTO_START", "AUTO_FAIL", "AUTO_WAIT", ...HOLDS] } },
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
      const waited = these[0]?.kind === "AUTO_WAIT";
      // a que parou no limite do dia não leu nada: não conta como tentativa
      const tries = Math.max(0, starts.length - these.filter((e) => e.kind === "AUTO_WAIT").length);
      if (!running && (tries >= MAX_TRIES || now.getTime() - p.submittedAt!.getTime() > LATE_MS)) return toPerson(waited ? "LIMIT" : "FAILED");
      const last = Math.max(p.submittedAt!.getTime(), ...these.map((e) => e.createdAt.getTime()));
      return [p.id, { by: "AGENT", tries, running, waited, nextAt: last + (waited ? FULL_MS : RETRY_MS) }];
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
  const hold = held(events);
  // barrado pela lei: o próximo já é de uma pessoa, mas ele não perde o botão de pedir
  const last = hold && hold !== "BARRED" ? undefined : events.find((e) => e.kind !== "AUTO_PERSON" && e.kind !== "TYPED");
  return last?.kind === "CHECK" && dataOf(last).origin === "AGENT" && dataOf(last).action === "FIX";
}

/** O próximo envio já é de uma pessoa, a pedido ou por suspeita: o agente não vai ler */
export async function byPerson(profileId: string, client: Tx = db): Promise<boolean> {
  return held(await client.courierEvent.findMany({ where: { profileId, kind: { in: HOLDS } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { kind: true, data: true } })) !== null;
}

/** O agente viu sinal de documento montado e nenhuma pessoa decidiu nada depois (purge.ts, quando ele apaga a conta) */
export async function underSuspicion(profileId: string, client: Tx = db): Promise<boolean> {
  const events = await client.courierEvent.findMany({ where: { profileId, kind: { in: [...HOLDS, "REJECTED"] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { kind: true, data: true } });
  const last = events.find((e) => suspicion(e) || (e.kind !== "AUTO_PERSON" && e.kind !== "PERSON_ASKED" && e.kind !== "TYPED" && dataOf(e).origin !== "AGENT"));
  return last?.kind === "AUTO_PERSON";
}

/** Em CourierBan.reason, o CPF de quem apagou a conta com uma exigência da lei em aberto. Não bloqueia nem recusa: só faz uma pessoa conferir o cadastro novo. Não diz qual exigência era */
export const LOOK = "LOOK";
/** o que bloqueia de verdade */
export const BLOCKS = { reason: { not: LOOK } };

/** Uma barreira segurava o próximo envio e nenhuma pessoa decidiu nada depois. Pedir uma pessoa não conta como decisão */
export async function leftBarred(profileId: string, client: Tx = db): Promise<boolean> {
  const events = await client.courierEvent.findMany({ where: { profileId, kind: { in: [...HOLDS, "REJECTED"] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { kind: true, data: true } });
  const end = events.findIndex((e) => e.kind === "REJECTED" || (e.kind === "CHECK" && dataOf(e).action === "APPROVE"));
  return barred(end < 0 ? events : events.slice(0, end));
}
export const mustLook = async (hash: string, now: Date, client: Tx = db): Promise<boolean> => (await client.courierBan.count({ where: { cpfHash: hash, reason: LOOK, until: { gt: now } } })) > 0;

/** Quem pôs esta pessoa na rede foi o agente? Mudança conferida depois não conta */
export async function approvedByAgent(profileId: string, client: Tx = db): Promise<boolean> {
  const list = await client.courierEvent.findMany({ where: { profileId, kind: "CHECK" }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { data: true } });
  const entry = list.map(dataOf).find((d) => d.action === "APPROVE" && d.first);
  return entry?.origin === "AGENT";
}
