/** Frases do admin da rede de motoboys que dependem de tempo, registro e números (funções puras). */
import type { CourierFileKind } from "@prisma/client";
import { plural } from "@/components/admin/texts";
import type { BadgeTone } from "@/components/ui/badge";
import type { Sign, Why } from "@/lib/courier/auto-check/decide";
import { MAX_FIXES } from "@/lib/courier/check-view";
import { ITEM_LABEL } from "@/lib/courier/rules";
import type { ItemKey } from "@/lib/courier/types";
import type { CourierRecord, StoreRecord } from "@/lib/courier/reviews";

const HOUR = 3_600_000;

/** "41 h", "2 dias"; "" = já passou. Arredonda para menos: é prazo */
export function leftText(until: string, now: Date): string {
  const ms = new Date(until).getTime() - now.getTime();
  if (ms <= 0) return "";
  if (ms < HOUR) return `${Math.max(1, Math.floor(ms / 60_000))} min`;
  const h = Math.floor(ms / HOUR);
  return h < 48 ? `${h} h` : plural(Math.floor(h / 24), "dia", "dias");
}

export function sinceText(at: string, now: Date): string {
  const min = Math.floor((now.getTime() - new Date(at).getTime()) / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60) return `há ${Math.floor(min / 60)} h`;
  return `há ${plural(Math.floor(min / 1440), "dia", "dias")}`;
}

/** Prazo da faxina das imagens; "" = não há imagem esperando */
export function picturesText(goneAt: string | null, now: Date): string {
  if (!goneAt) return "";
  const left = leftText(goneAt, now);
  return left ? `Imagens somem em ${left}` : "Imagens já passaram do prazo";
}

export const FILE_LABEL: Record<CourierFileKind, string> = {
  CNH: "CNH", CNH_BACK: "Verso da CNH", SELFIE: "Selfie", PHOTO: "Foto do perfil", PHOTO_NEW: "Foto nova", COURSE: "Curso", BIKE_DOC: "Documento da moto",
};

/** cor do selo da situação (courierView) */
export const VIEW_TONE: Record<string, BadgeTone> = { APPROVED: "mint", PENDING: "amber", FIX: "amber", PAUSED: "danger", CNH_EXPIRED: "danger", REJECTED: "danger", REMOVED: "danger", DRAFT: "neutral" };

export const RECORD_NONE = "Ainda não trabalhou pela rede.";

export function courierRecordText(r: CourierRecord): string {
  const list = [
    r.days && `${plural(r.days, "dia", "dias")} em ${plural(r.stores, "loja", "lojas")}`,
    r.reviewed && `${r.again} de ${r.reviewed} chamariam de novo`,
    r.noShows && plural(r.noShows, "falta", "faltas"),
  ].filter(Boolean);
  return list.join(" · ") || RECORD_NONE;
}

export function storeRecordText(r: StoreRecord): string {
  const list = [
    r.days && plural(r.days, "dia", "dias"),
    r.toPay && `pagamentos confirmados: ${r.paid} de ${r.toPay}`,
    r.reviewed && `${r.again} de ${r.reviewed} trabalhariam de novo`,
    r.lateCancels && `desmarcou em cima da hora: ${plural(r.lateCancels, "vez", "vezes")}`,
  ].filter(Boolean);
  return list.join(" · ") || RECORD_NONE;
}

const FIELD: Record<string, string> = { fullName: "nome", publicName: "nome nas lojas", cpf: "CPF", birth: "nascimento" };
const EVENT: Record<string, string> = {
  SENT: "Mandou o cadastro",
  AUTO_START: "O agente começou a ler",
  AUTO_FAIL: "A leitura do agente falhou",
  AUTO_WAIT: "Limite de leituras do dia: o agente tenta de novo depois",
  TYPED: "Mudou dados do cadastro",
  AUTO_PERSON: "Passou para uma pessoa",
  PERSON_ASKED: "Pediu para uma pessoa conferir",
  CHECK_UNDONE: "Aprovação desfeita: voltou para a conferência",
  REJECTED: "Não aprovado",
  REOPENED: "Cadastro reaberto",
  CPF_CLASH: "CPF não pôde ser usado",
  CPF_OPEN: "CPF aberto",
  CONTRACT_OPEN: "Contrato aberto",
  SIGN_AGAIN: "Proposta voltou para ele aceitar de novo",
  DEAL_COUNTERED: "Outro valor na proposta",
  UNDONE: "Contrato desfeito nos primeiros 15 minutos",
  REPLACE_ASKED: "Pediu para mandar outro no lugar",
  SETTLEMENT: "Acerto do dia enviado",
  DEFENSE_ASKED: "Pausado, com prazo para contar o lado dele",
  DEFENSE: "Contou o lado dele",
  CASE_CLOSED: "Caso encerrado",
  REMOVED: "Fora da rede",
  RESTORED: "De volta à rede",
  STORE_ALLOWED: "Loja liberada",
  STORE_STOPPED: "Loja fora da rede",
  UNPAID_LIFTED: "Trava de pagamento liberada",
  WAITLIST: "Pediu aviso de cidade aberta",
};
const list = new Intl.ListFormat("pt-BR", { type: "conjunction" });

/** Por que o agente deixou a decisão para uma pessoa */
export const WHY_TEXT: Record<Why, string> = {
  TAMPER: "Sinal de montagem em um arquivo",
  ORDERS: "Uma imagem tem texto tentando dar ordens ao agente",
  CPF: "CPF repetido ou bloqueado",
  STRANGE: "A leitura voltou sem sentido",
  FAILED: "A leitura falhou",
  NO_KEY: "O agente está desligado",
  LIMIT: "Passou do limite de leituras do dia",
  REVIEW: "Pediu uma pessoa, ou você mandou de volta",
  SUSPECT: "Um envio de antes ficou sob suspeita e ninguém aprovou depois",
  BARRED: "A CNH de um envio de antes não passava pela lei. Confira com cuidado a de agora: pode ser de outra pessoa",
  RETURN: "Este CPF já teve um cadastro aqui, e a pessoa apagou a conta antes de resolver uma exigência. Confira com cuidado. Isto não impede a aprovação",
  FIXES: `O agente já pediu correção ${MAX_FIXES} vezes`,
  RULE: "As regras não deixam o agente decidir",
};
const SIGN: Record<Sign, string> = { font: "fonte trocada", edge: "borda ou recorte", screen: "foto de tela", sample: "documento de exemplo", other: "algo estranho" };

type AgentData = { origin?: string; action?: string; first?: boolean; files?: CourierFileKind[]; items?: { catA?: string; ear?: string }; sheet?: Partial<Record<ItemKey, string>>; why?: Why; signs?: { file: CourierFileKind; signs: Sign[] }[]; text?: string };
/** O que o agente viu, item por item, sem nenhum valor lido; null = este registro não é uma leitura dele */
export function agentRead(data: unknown): { ok: string; bad: string; unseen: string; note?: string } | null {
  const d = (data && typeof data === "object" ? data : {}) as AgentData;
  if (d.origin !== "AGENT" || !d.sheet) return null;
  // aprovado pela palavra dele, porque a CNH não mostra a data: a leitura mesmo não aconteceu
  const byWord = (k: "catA" | "ear") => d.action === "APPROVE" && d.items?.[k] === "DECLARED" && d.sheet![k] === "MATCH";
  const sheet = { ...d.sheet, ...(byWord("catA") ? { catA: "UNABLE" } : {}), ...(byWord("ear") ? { ear: "" } : {}) };
  // na suspeita ele para antes de comparar: não há item para mostrar
  if (d.why && !Object.values(sheet).some((m) => m !== "UNABLE")) return null;
  // numa mudança, só conta o que ele mandou; a foto nova vem sem selfie nem código
  const sentAny = (...kinds: CourierFileKind[]) => kinds.some((k) => d.files?.includes(k));
  const must: ItemKey[] = d.first !== false ? ["cpf", "cnh", "catA", "ear", ...(sentAny("SELFIE", "PHOTO") ? (["face"] as const) : [])] : [...(sentAny("CNH", "CNH_BACK") ? (["cpf", "cnh", "catA", "ear"] as const) : []), ...(sentAny("PHOTO_NEW", "SELFIE") ? (["face"] as const) : [])];
  const label = (k: ItemKey) => (k === "face" && sentAny("SELFIE") ? "selfie com código" : ITEM_LABEL[k]);
  const by = (mark: string, keys = Object.keys(ITEM_LABEL) as ItemKey[]) => list.format(keys.filter((k) => sheet[k] === mark).map(label));
  // do que não é obrigatório, "não leu" é o normal: ele nem mandou
  return { ok: by("MATCH"), bad: by("NO"), unseen: by("UNABLE", must), ...(byWord("ear") ? { note: "O verso não mostra o número da CNH da frente: a EAR ficou como ele declarou." } : {}) };
}
const wordsOf = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 2);
/** O nome que a loja vê não tem nenhuma palavra do nome da CNH. Pode ser apelido ou nome social: só avisa o dono */
export const nameDiffers = (shown: string, legal: string) => Boolean(shown.trim() && legal.trim()) && !wordsOf(shown).some((w) => wordsOf(legal).includes(w));

/** "Sinal de montagem em um arquivo. CNH: fonte trocada." */
export function whyText(data: unknown): string {
  const d = (data && typeof data === "object" ? data : {}) as AgentData;
  const parts = [d.why && WHY_TEXT[d.why], ...(d.signs ?? []).map((s) => `${FILE_LABEL[s.file]}: ${list.format(s.signs.map((x) => SIGN[x]))}`)].filter(Boolean).map((t) => `${t}.`);
  return [...parts, d.text].filter(Boolean).join(" ");
}

/** Uma linha do histórico. Nunca mostra valor de dado pessoal: o registro também não guarda */
export function eventText(e: { kind: string; data: unknown }): { title: string; detail: string } {
  const d = (e.data && typeof e.data === "object" ? e.data : {}) as { action?: string; first?: boolean; reason?: unknown; fields?: string[]; file?: string; undone?: boolean };
  const detail = typeof d.reason === "string" ? d.reason : "";
  const first = d.first !== false;
  if (e.kind === "CHECK") return { title: d.action === "FIX" ? "Pedido de correção" : d.action === "REJECT" ? "Mudança não aceita" : first ? "Aprovado" : "Mudança aceita", detail };
  if (e.kind === "CORRECTED") return { title: `Dados corrigidos${d.fields?.length ? `: ${list.format(d.fields.map((f) => FIELD[f] ?? f))}` : ""}`, detail };
  if (e.kind === "FILE_OPEN") return { title: `Documento aberto${d.file ? `: ${FILE_LABEL[d.file as CourierFileKind] ?? d.file}` : ""}`, detail };
  if (e.kind === "AUTO_PERSON") return { title: EVENT.AUTO_PERSON, detail: whyText(d) };
  if (e.kind === "REJECTED" && d.undone) return { title: "Aprovação desfeita: fora da rede", detail };
  return { title: EVENT[e.kind] ?? "Registro", detail };
}
