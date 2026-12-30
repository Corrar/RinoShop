import "server-only";
import type { CourierFileKind, CourierProfile, Prisma } from "@prisma/client";
import { localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { servedCityBySlug } from "@/lib/served-cities";
import { storeZone } from "@/lib/store-zone";
import type { Bar } from "./auto-check/decide";
import { approvedByAgent, canAskPerson, LOOK } from "./auto-check/state";
import { fraudUntil } from "./cases";
import { cancelFutureDays, storeUnpaidLock } from "./day";
import { AGAIN_EVENT, dealUntil } from "./deal-view";
import { DOC_KINDS, FILE_READ_MS, lockProfile, noLeak } from "./files";
import { announce } from "./notify";
import { CLASH, correctionSchema, cpfProblem, fieldsFail, oneByOne, SEALED, zodFail } from "./profile";
import { ANSWER_BY, COURIER_RULES, fullYears, isDayKey, ITEM_LABEL, itemState, REJECT_REASONS } from "./rules";
import { cpfHash, open, seal } from "./secret";
import { parseDealTerms } from "./terms";
import type { Fail, FixAsk, ItemKey, Items, Result, Tx } from "./types";

/**
 * Conferência do cadastro do motoboy e entrada da loja. O agente (auto-check/) e o dono do Vitraa decidem pelo
 * mesmo caminho: `decide` é o único lugar que aprova alguém.
 */

/** Bateu / Não bateu / Não consegui, por item da ficha */
export type Sheet = Record<ItemKey, "MATCH" | "NO" | "UNABLE">;

const KEYS = Object.keys(ITEM_LABEL) as ItemKey[];
/** o WhatsApp não entra: sem conferência, a loja lê "ele declarou" */
const MUST: ItemKey[] = ["cpf", "cnh", "catA", "ear"];
/** Selfie e foto não são pedidas na entrada: o rosto só precisa bater quando ele mandou uma das duas */
const withFace = (files: Set<CourierFileKind>): ItemKey[] => (files.has("SELFIE") || files.has("PHOTO") ? [...MUST, "face"] : MUST);
/** só conta como conferido com o comprovante na mão */
const PROOF: Partial<Record<ItemKey, CourierFileKind>> = { course: "COURSE", redPlate: "BIKE_DOC", inspection: "BIKE_DOC" };
/** nestes, os dados não eram dele: o CPF volta a ficar livre para o dono de verdade */
const FREES_CPF: (keyof typeof REJECT_REASONS)[] = ["MISMATCH", "NOT_SAME", "CPF"];
const REASON_MAX = 300;

const no = (message: string, code: Fail["code"] = "NOT_ALLOWED"): Fail => ({ ok: false, message, code });
const names = (keys: ItemKey[]) => keys.map((k) => ITEM_LABEL[k]).join(", ");

/** A ação já exige o dono do Vitraa; aqui é conferido de novo no banco */
export const isAdmin = async (userId: string) => (await db.user.count({ where: { id: userId, role: "ADMIN", active: true } })) > 0;

type Decision = {
  profileId: string;
  action: "APPROVE" | "FIX" | "REJECT";
  sheet: Sheet;
  /** validade lida na CNH ("AAAA-MM-DD"). Sem ela vale a que ele declarou; numa CNH nova é obrigatória */
  cnhExpires?: string;
  /** FIX: o que corrigir, escrito para ele. REJECT: chave de REJECT_REASONS */
  reason?: string;
  badFiles?: CourierFileKind[];
  /** FIX do agente: qual arquivo responde a cada frase de `reason` */
  asks?: FixAsk[];
  /** FIX do agente: a CNH lida não passava pela lei. Só o sinal */
  bar?: Bar;
  /** a CNH não mostra a data da categoria A: vale a declaração, e a loja lê "ele declarou" */
  catADeclared?: boolean;
  /** a EAR estava num verso sem o número da CNH: vale a declaração, e a loja lê "ele declarou" */
  earDeclared?: boolean;
  /** `submittedAt` que estava na tela: se ele mandou outra coisa depois, a decisão não vale */
  seen?: string;
};
/** Quem decide. `same`: os dados do cadastro ainda são os que o agente comparou */
type Who = { adminId: string } | { model: string; same: (p: CourierProfile) => boolean };

/** Linhas que precisam de "Bateu" numa mudança de quem já está na rede: só o que ele mexeu */
function touched(p: Pick<CourierProfile, "items">, files: Set<CourierFileKind>): ItemKey[] {
  const need = new Set<ItemKey>(MUST.filter((k) => k !== "catA" && k !== "ear" && itemState(p.items as Items, k) !== "CHECKED"));
  if (files.has("CNH") || files.has("CNH_BACK")) for (const k of ["cnh", "catA", "ear"] as const) need.add(k);
  if (files.has("PHOTO_NEW") || files.has("SELFIE")) need.add("face");
  return [...need];
}

/** O que precisa de "Bateu" para aprovar, para a tela da conferência mostrar só isso como obrigatório */
export const neededRows = (p: { items: Items; member: boolean }, files: CourierFileKind[]): ItemKey[] => (p.member ? touched(p, new Set(files)) : [...withFace(new Set(files))]);

type Row = { kind: CourierFileKind; createdAt: Date };

/** O que grava na aprovação, ou por que ainda não dá. Curso, placa vermelha e vistoria que faltam nunca impedem */
function approval(p: CourierProfile, rows: Row[], i: Decision, sheet: Sheet, first: boolean, agent: boolean, now: Date): Fail | { data: Prisma.CourierProfileUpdateInput; items: Items } {
  const items = { ...((p.items ?? {}) as Items) };
  const files = new Set(rows.map((r) => r.kind));
  // "Não bateu" em algo que ele nem disse ter não é divergência: é só o que falta, e o que falta não impede
  const nothing = (k: ItemKey) => {
    if (k === "plate") return !p.hasBike;
    const proof = PROOF[k];
    // o agente leu no documento que ele não tem: a loja lê que falta, e isso nunca segura ninguém
    if (proof && agent) return true;
    return proof !== undefined && !files.has(proof) && ["NO", "UNKNOWN"].includes(itemState(items, k));
  };
  const wrong = KEYS.filter((k) => sheet[k] === "NO" && !nothing(k));
  if (wrong.length) return no(`Não bateu: ${names(wrong)}. Peça correção ou recuse.`);
  const need = first ? withFace(files) : touched(p, files);
  const open = need.filter((k) => sheet[k] !== "MATCH");
  if (open.length) return no(`Falta conferir: ${names(open)}.`);
  // a foto do perfil não tem prazo; o resto ninguém abre depois de 5 dias, então ninguém conferiu
  if ((first && !files.has("CNH")) || rows.some((r) => r.kind !== "PHOTO" && now.getTime() - r.createdAt.getTime() > FILE_READ_MS))
    return no("Uma das imagens já passou do prazo ou não está mais aqui. Peça para mandar de novo.", "EXPIRED");

  const newCnh = first || files.has("CNH");
  const expires = i.cnhExpires || (first ? p.cnhExpires?.toISOString().slice(0, 10) : undefined);
  if (newCnh) {
    const today = localDayKey(now, storeZone(servedCityBySlug(p.citySlug)?.uf));
    const wrongDate = !expires ? "Informe a validade que está na CNH." : !isDayKey(expires) || fullYears(today, expires) > 20 ? "Confira a validade da CNH." : expires < today ? "Esta CNH está vencida." : null;
    if (wrongDate) return { ok: false, message: wrongDate, errors: { cnhExpires: [wrongDate] } };
  }
  for (const k of KEYS) {
    const proof = PROOF[k];
    if ((k === "plate" || proof === "BIKE_DOC") && !p.hasBike) continue;
    if (proof && !files.has(proof)) continue;
    if (agent && proof && sheet[k] === "NO") items[k] = "NO";
    if (sheet[k] !== "MATCH") continue;
    items[k] = (k === "catA" && i.catADeclared) || (k === "ear" && i.earDeclared) ? "DECLARED" : "CHECKED";
  }
  // o selo diz a data em que CPF, CNH e foto foram conferidos: numa mudança pequena ela não anda
  const all = (["cpf", "cnh", "face"] as const).every((k) => sheet[k] === "MATCH");
  return {
    items,
    data: {
      items, submittedAt: null, refSealed: null, phoneCode: null,
      ...(sheet.phone === "MATCH" ? { phoneOkAt: now } : {}),
      ...(newCnh ? { cnhExpires: new Date(`${expires}T00:00:00.000Z`) } : {}),
      ...(first ? { status: "APPROVED" as const, statusReason: "", statusUntil: null } : {}),
      ...(p.status === "APPROVED" ? { statusReason: "" } : {}),
      ...(first || all ? { checkedAt: now } : {}),
    },
  };
}

/** A foto nova passa a valer; a antiga sai. A data vira a de agora: é por ela que a porta sabe que a foto mudou (doorView) */
export async function promotePhoto(tx: Tx, profileId: string, now: Date) {
  await tx.courierFile.deleteMany({ where: { profileId, kind: "PHOTO" } });
  await tx.courierFile.updateMany({ where: { profileId, kind: "PHOTO_NEW" }, data: { kind: "PHOTO", createdAt: now } });
}

/** Decisão do dono do Vitraa, à mão. Vale também para o cadastro que o agente está lendo agora */
export async function decideProfile(adminId: string, i: Decision, now: Date): Promise<Result> {
  if (!(await isAdmin(adminId))) return no("Só o Vitraa faz isto.");
  if (i.action === "FIX" && typeof i.reason === "string" && i.reason.trim().length > REASON_MAX) return { ok: false, message: FIX_TEXT, errors: { reason: [FIX_TEXT] } };
  return decide({ adminId }, i, now);
}

/**
 * Decisão do agente (auto-check/run.ts), já comparada pelo código. Só aprova ou pede correção: recusar, bloquear CPF
 * e tirar alguém da rede é sempre de uma pessoa.
 */
export const decideByAgent = (who: Extract<Who, { model: string }>, i: Omit<Decision, "action" | "seen"> & { action: "APPROVE" | "FIX"; seen: string }, now: Date): Promise<Result> =>
  i.action === "APPROVE" || i.action === "FIX" ? decide(who, i, now) : Promise.resolve(no("O agente não decide isto."));

const FIX_TEXT = `Escreva o que ele precisa corrigir, com até ${REASON_MAX} letras.`;
/** O que a recusa grava, e o bloqueio do CPF quando o documento é falso. Sempre decisão de uma pessoa */
const rejected = (key: keyof typeof REJECT_REASONS) => ({ status: "REJECTED" as const, statusReason: REJECT_REASONS[key], statusUntil: null, ...(FREES_CPF.includes(key) ? { cpfHash: null } : {}) });
async function banFake(tx: Tx, p: CourierProfile, key: keyof typeof REJECT_REASONS, now: Date) {
  if (key !== "FAKE" || !p.cpfHash) return;
  // o cadastro recusado sai em 6 meses (purge.ts); o bloqueio do CPF é o que vale até o fim do prazo
  const ban = { reason: REJECT_REASONS.FAKE, until: fraudUntil(now) };
  await tx.courierBan.upsert({ where: { cpfHash: p.cpfHash }, create: { cpfHash: p.cpfHash, ...ban }, update: ban });
}

/**
 * Decide o cadastro que está na fila. Aprovar e recusar apagam documentos e código na mesma transação; pedir
 * correção apaga só o que veio ruim. Quem já está na rede continua nela nas três respostas: a decisão é só sobre a
 * mudança que ele mandou.
 */
async function decide(who: Who, i: Decision, now: Date): Promise<Result> {
  const agent = "model" in who;
  if (!["APPROVE", "FIX", "REJECT"].includes(i.action)) return no("Escolha aprovar, pedir correção ou recusar.");
  const sheet = Object.fromEntries(KEYS.map((k) => [k, ["MATCH", "NO"].includes(i.sheet?.[k]) ? i.sheet[k] : "UNABLE"])) as Sheet;
  const text = typeof i.reason === "string" ? i.reason.trim() : "";
  const key = Object.hasOwn(REJECT_REASONS, text) ? (text as keyof typeof REJECT_REASONS) : null;
  const reasonFail = (message: string): Fail => ({ ok: false, message, errors: { reason: [message] } });
  if (i.action === "FIX" && text.length < 5) return reasonFail(FIX_TEXT);
  if (i.action === "REJECT" && !key) return reasonFail("Escolha o motivo da lista.");

  const r = await noLeak("decidir cadastro", () =>
    db.$transaction(async (tx): Promise<Result<{ kept: ItemKey[] }>> => {
      const p = await lockProfile(tx, { id: i.profileId });
      if (!p) return no("Cadastro não encontrado.", "NOT_FOUND");
      const first = p.status === "PENDING";
      if (!p.submittedAt || !(first || p.status === "APPROVED" || p.status === "PAUSED")) return no("Este cadastro não está mais na fila.", "STALE");
      if (i.seen && i.seen !== p.submittedAt.toISOString()) return no("Ele mandou outra coisa enquanto você conferia. Abra de novo.", "STALE");
      if (agent && !who.same(p)) return no("Os dados do cadastro mudaram no meio da leitura.", "STALE");
      const rows = await tx.courierFile.findMany({ where: { profileId: p.id }, select: { kind: true, createdAt: true } });
      let items = (p.items ?? {}) as Items;
      let kept: ItemKey[] = [];
      let asks: FixAsk[] | undefined;

      if (i.action === "APPROVE") {
        const a = approval(p, rows, i, sheet, first, agent, now);
        if (!("data" in a)) return a;
        items = a.items;
        kept = (Object.keys(PROOF) as ItemKey[]).filter((k) => sheet[k] === "MATCH" && items[k] !== "CHECKED");
        await tx.courierProfile.update({ where: { id: p.id }, data: a.data });
        // uma pessoa conferiu: a marca de quem saiu com uma exigência em aberto já serviu
        if (!agent && p.cpfHash) await tx.courierBan.deleteMany({ where: { cpfHash: p.cpfHash, reason: LOOK } });
        if (rows.some((f) => f.kind === "PHOTO_NEW")) await promotePhoto(tx, p.id, now);
        await tx.courierFile.deleteMany({ where: { profileId: p.id, kind: { in: [...DOC_KINDS] } } });
      } else if (i.action === "FIX") {
        // a foto que está no ar não sai: a ruim é a que ele acabou de mandar
        const bad = (Array.isArray(i.badFiles) ? i.badFiles : []).map((k) => (!first && k === "PHOTO" ? "PHOTO_NEW" : k)).filter((k) => rows.some((f) => f.kind === k));
        asks = (agent && i.asks) || [{ text, files: bad }];
        await tx.courierFile.deleteMany({ where: { profileId: p.id, kind: { in: bad } } });
        await tx.courierProfile.update({ where: { id: p.id }, data: { submittedAt: null, ...(first ? { status: "FIX", statusReason: text, statusUntil: null } : {}) } });
      } else {
        await tx.courierFile.deleteMany({ where: { profileId: p.id, ...(first ? {} : { kind: { not: "PHOTO" } }) } });
        await tx.courierProfile.update({
          where: { id: p.id },
          data: {
            submittedAt: null, refSealed: null, phoneCode: null,
            ...(first ? rejected(key!) : {}),
          },
        });
        if (first) await banFake(tx, p, key!, now);
      }
      await tx.courierEvent.create({
        data: {
          // "REJECTED": é deste registro que cases.ts conta o prazo da nova análise
          profileId: p.id, actorId: agent ? null : who.adminId, kind: first && i.action === "REJECT" ? "REJECTED" : "CHECK", createdAt: now,
          data: {
            ...(agent ? { origin: "AGENT", model: who.model } : {}), action: i.action, first, files: rows.map((f) => f.kind).sort(), sheet, items, reason: i.action === "FIX" ? text : key ? REJECT_REASONS[key] : "", ...(asks ? { asks } : {}), ...(agent && i.bar ? { bar: i.bar } : {}),
            // quanto a pessoa esperou, para os números do dono
            waitH: Math.round((now.getTime() - p.submittedAt.getTime()) / 3_600_000),
          },
        },
      });
      return { ok: true, kept };
    }),
  );
  if (!r.ok) return r;
  announce({ kind: "PROFILE_RESULT", profileId: i.profileId });
  if (i.action === "FIX") return { ok: true, message: "Pedido de correção enviado." };
  if (i.action === "REJECT") return { ok: true, message: "Resposta enviada. Os documentos foram apagados." };
  return { ok: true, message: `Aprovado. Os documentos foram apagados.${r.kept.length ? ` Sem comprovante, continua como ele declarou: ${names(r.kept)}.` : ""}` };
}

/** Nova análise aceita: quem não foi aprovado volta a mandar o cadastro. `text` é o que ele lê */
export async function reopenProfile(adminId: string, profileId: string, text: string, now: Date): Promise<Result> {
  if (!(await isAdmin(adminId))) return no("Só o Vitraa faz isto.");
  const reason = typeof text === "string" ? text.trim() : "";
  if (reason.length < 5 || reason.length > REASON_MAX) return { ok: false, message: `Escreva o que ele precisa mandar, com até ${REASON_MAX} letras.`, errors: { reason: ["Escreva o que ele precisa mandar."] } };
  const done = await noLeak("reabrir cadastro", () =>
    db.$transaction(async (tx) => {
      const p = await lockProfile(tx, { id: profileId });
      if (p?.status !== "REJECTED") return false;
      await tx.courierProfile.update({ where: { id: p.id }, data: { status: "FIX", statusReason: reason, statusUntil: null, submittedAt: null } });
      if (p.cpfHash) await tx.courierBan.deleteMany({ where: { cpfHash: p.cpfHash, reason: REJECT_REASONS.FAKE } });
      await tx.courierEvent.create({ data: { profileId: p.id, actorId: adminId, kind: "REOPENED", data: { reason }, createdAt: now } });
      return true;
    }),
  );
  if (!done) return no("Só volta por aqui quem não foi aprovado.", "NOT_FOUND");
  announce({ kind: "PROFILE_RESULT", profileId });
  return { ok: true, message: "Cadastro reaberto. Ele já pode mandar de novo." };
}

/* ---------- discordar do agente ---------- */

/**
 * "Quero que uma pessoa confira": quem recebeu um pedido de correção do agente e não concorda. Vale para o próximo
 * envio e continua até alguém aprovar (auto-check/state.ts).
 */
export async function askPerson(userId: string, now: Date): Promise<Result> {
  const done = await noLeak("pedir uma pessoa", () =>
    db.$transaction(async (tx) => {
      const p = await lockProfile(tx, { userId });
      if (!p) return false;
      const last = await tx.courierEvent.findFirst({ where: { profileId: p.id, kind: "PERSON_ASKED" }, orderBy: { createdAt: "desc" }, select: { createdAt: true } });
      if (last && (await tx.courierEvent.count({ where: { profileId: p.id, kind: "CHECK", createdAt: { gt: last.createdAt } } })) === 0) return true;
      if (!(await canAskPerson(p.id, tx))) return false;
      await tx.courierEvent.create({ data: { profileId: p.id, actorId: userId, kind: "PERSON_ASKED", createdAt: now } });
      return true;
    }),
  );
  if (!done) return no("Não há resposta automática para rever agora.");
  return { ok: true, message: `Combinado. Mande de novo o que falta: uma pessoa do Vitraa confere ${ANSWER_BY}.` };
}

/**
 * O dono do Vitraa desfaz o que o agente aprovou. CHECK: volta para a conferência, e quem confere a próxima é uma
 * pessoa. OUT: não aprovado, com motivo da lista, como numa recusa; ele pode pedir nova análise. Nos dois, sai da
 * lista das lojas e os dias que ainda não começaram são desmarcados. O que uma pessoa aprovou só sai por um caso
 * (cases.ts), com defesa antes.
 */
export async function undoApproval(adminId: string, profileId: string, i: { to: "CHECK" | "OUT"; reason: string }, now: Date): Promise<Result> {
  if (!(await isAdmin(adminId))) return no("Só o Vitraa faz isto.");
  const reason = typeof i.reason === "string" ? i.reason.trim() : "";
  const key = Object.hasOwn(REJECT_REASONS, reason) ? (reason as keyof typeof REJECT_REASONS) : null;
  const bad = i.to === "CHECK" ? (reason.length < 5 || reason.length > REASON_MAX ? `Escreva o que ele precisa mandar, com até ${REASON_MAX} letras.` : null) : i.to === "OUT" ? (key ? null : "Escolha o motivo da lista.") : "Escolha o que fazer.";
  if (bad) return { ok: false, message: bad, errors: { reason: [bad] } };
  const r = await noLeak("desfazer aprovação", () =>
    db.$transaction(async (tx): Promise<Fail | { ok: true; dayIds: string[] }> => {
      const p = await lockProfile(tx, { id: profileId });
      if (!p) return no("Cadastro não encontrado.", "NOT_FOUND");
      if (p.status !== "APPROVED") return no("Só dá para desfazer de quem está na rede. Quem está pausado se decide pelo caso.");
      if (!(await approvedByAgent(p.id, tx))) return no("Quem aprovou foi uma pessoa. Para tirar da rede, abra um caso.");
      // com o perfil travado, na mesma ordem de quando um caso tira alguém da rede
      const { dayIds } = await cancelFutureDays(tx, { profileId: p.id }, "ADMIN", now);
      const items = Object.fromEntries(Object.entries(p.items as Items).map(([k, v]) => [k, v === "CHECKED" ? "DECLARED" : v]));
      await tx.courierFile.deleteMany({ where: { profileId: p.id } });
      await tx.courierProfile.update({
        where: { id: p.id },
        data: { submittedAt: null, phoneCode: null, checkedAt: null, items, ...(i.to === "CHECK" ? { status: "FIX", statusReason: reason, statusUntil: null } : rejected(key!)) },
      });
      if (i.to === "OUT") await banFake(tx, p, key!, now);
      await tx.courierEvent.create({
        // "REJECTED": é deste registro que cases.ts conta o prazo da nova análise
        data: { profileId: p.id, actorId: adminId, kind: i.to === "OUT" ? "REJECTED" : "CHECK_UNDONE", data: { action: i.to === "OUT" ? "REJECT" : "UNDO", undone: true, reason: key ? REJECT_REASONS[key] : reason }, createdAt: now },
      });
      return { ok: true, dayIds };
    }),
  );
  if (!r.ok) return r;
  announce({ kind: "PROFILE_RESULT", profileId });
  for (const dayId of r.dayIds) announce({ kind: "DAY_CANCELLED", dayId });
  return { ok: true, message: i.to === "OUT" ? "Fora da rede. Ele pode pedir nova análise." : "Voltou para a conferência. Quando ele mandar de novo, quem confere é você." };
}

/* ---------- dado errado de quem já entrou ---------- */

const CORRECT_REASON = "Escreva por que está corrigindo, sem repetir nome, CPF nem data.";

/** O que está errado na data nova, ou null. Vale a idade de hoje, no relógio da cidade dele, como na tela 1 do cadastro */
function birthProblem(birth: string, citySlug: string, now: Date): string | null {
  const uf = servedCityBySlug(citySlug)?.uf;
  const today = localDayKey(now, storeZone(uf));
  if (!isDayKey(birth) || birth >= today || fullYears(birth, today) > 100) return "Confira a data de nascimento.";
  const minAge = COURIER_RULES[uf as keyof typeof COURIER_RULES]?.minAge ?? 21;
  return fullYears(birth, today) < minAge ? `Por esta data ele tem menos de ${minAge} anos. A lei pede ${minAge} anos ou mais.` : null;
}

/**
 * Proposta que ele já assinou e a loja ainda não respondeu volta para ele: a assinatura guardou o nome e o CPF
 * antigos, e o contrato sairia com os novos. A versão sobe (a assinatura antiga fica só como registro da versão
 * dela) e o prazo recomeça. Com o perfil travado: ninguém fecha contrato no meio. Devolve quantas voltaram.
 */
async function signAgain(tx: Tx, adminId: string, profileId: string, now: Date): Promise<number> {
  const waiting = await tx.courierDeal.findMany({
    where: { profileId, status: "PROPOSED", waitingFor: "STORE", expiresAt: { gt: now } }, orderBy: { id: "asc" },
    select: { id: true, storeId: true, version: true, terms: true, job: { select: { kind: true } }, signatures: { where: { side: "COURIER" }, select: { version: true } } },
  });
  let back = 0;
  for (const d of waiting.filter((d) => d.signatures.some((s) => s.version === d.version))) {
    // a loja pode ter recusado ou mudado a proposta agora mesmo: aí esta não é mais a que ele assinou
    const { count } = await tx.courierDeal.updateMany({
      where: { id: d.id, version: d.version, status: "PROPOSED", waitingFor: "STORE" },
      data: { version: d.version + 1, waitingFor: "COURIER", expiresAt: dealUntil(d.job?.kind ?? "INVITE", parseDealTerms(d.terms), now) },
    });
    if (!count) continue;
    await tx.courierEvent.create({ data: { kind: AGAIN_EVENT, profileId, storeId: d.storeId, dealId: d.id, actorId: adminId, data: { version: d.version }, createdAt: now } });
    back++;
  }
  return back;
}

/**
 * Nome, nome que as lojas veem, CPF e nascimento de quem já está na rede (ele mesmo não muda). O registro guarda quais campos e por quê, nunca
 * os valores. O contrato fechado fica como foi assinado, a proposta em aberto que ele assinou volta para ele, e a pessoa é avisada. Quem ainda
 * não entrou corrige sozinho.
 */
export async function correctMember(adminId: string, profileId: string, i: { fullName?: string; publicName?: string; cpf?: string; birth?: string }, reason: string, now: Date): Promise<Result> {
  if (!(await isAdmin(adminId))) return no("Só o Vitraa faz isto.");
  const parsed = correctionSchema.safeParse(i);
  if (!parsed.success) return zodFail(parsed.error);
  const { fullName, publicName, cpf, birth } = parsed.data;
  if (!fullName && !publicName && !cpf && !birth) return no("Preencha o que precisa ser corrigido.");
  const why = typeof reason === "string" ? reason.replace(/\s+/g, " ").trim() : "";
  // seis números já são quase uma data ou metade de um CPF
  if (why.length < 5 || why.length > REASON_MAX || why.replace(/\D/g, "").length >= 6) return fieldsFail({ reason: [CORRECT_REASON] });
  const r = await noLeak("corrigir cadastro", () =>
    db.$transaction(async (tx): Promise<Fail | { ok: true; fields: string[]; again: number }> => {
      await oneByOne(tx);
      const p = await lockProfile(tx, { id: profileId });
      if (!p) return no("Cadastro não encontrado.", "NOT_FOUND");
      if (p.status !== "APPROVED" && p.status !== "PAUSED") return no("Só dá para corrigir aqui o cadastro de quem já está na rede.");
      if ([p.legalName, fullName].some((name) => name && why.toLowerCase().includes(name.toLowerCase()))) return fieldsFail({ reason: [CORRECT_REASON] });
      const data: Prisma.CourierProfileUpdateInput = {};
      const fields: string[] = [];
      if (fullName && fullName !== p.legalName) {
        data.legalName = fullName;
        fields.push("fullName");
      }
      if (publicName && publicName !== p.publicName) {
        data.publicName = publicName;
        fields.push("publicName");
      }
      if (cpf && cpf !== open(p.cpfSealed, SEALED.cpf)) {
        const hash = cpfHash(cpf);
        if (await cpfProblem(tx, hash, p.id, now)) return CLASH;
        Object.assign(data, { cpfHash: hash, cpfSealed: seal(cpf, SEALED.cpf) });
        fields.push("cpf");
      }
      if (birth && birth !== p.birthDate?.toISOString().slice(0, 10)) {
        const wrong = birthProblem(birth, p.citySlug, now);
        if (wrong) return fieldsFail({ birth: [wrong] });
        data.birthDate = new Date(`${birth}T00:00:00.000Z`);
        fields.push("birth");
      }
      let again = 0;
      if (fields.length) {
        await tx.courierProfile.update({ where: { id: p.id }, data });
        await tx.courierEvent.create({ data: { profileId: p.id, actorId: adminId, kind: "CORRECTED", data: { fields, reason: why }, createdAt: now } });
        // o nome que as lojas veem não entra na assinatura
        if (fields.some((f) => f !== "publicName")) again = await signAgain(tx, adminId, p.id, now);
      }
      return { ok: true, fields, again };
    }),
  );
  if (!r.ok) return r;
  if (!r.fields.length) return { ok: true, message: "Nada mudou: os dados já eram estes." };
  announce({ kind: "PROFILE_CORRECTED", profileId });
  const back = r.again === 1 ? " 1 proposta que esperava a loja voltou para ele aceitar de novo." : r.again ? ` ${r.again} propostas que esperavam a loja voltaram para ele aceitar de novo.` : "";
  return { ok: true, message: `Cadastro corrigido. Ele foi avisado.${back}` };
}

/** Libera ou tira a loja. Tirar só impede contratos novos: os fechados seguem até o fim */
export async function allowStore(adminId: string, storeId: string, on: boolean): Promise<Result> {
  if (!(await isAdmin(adminId))) return no("Só o Vitraa faz isto.");
  return setStore(adminId, storeId, on);
}

/**
 * A loja que pediu entrada e não tem nada contra entra na hora: loja no ar, documento e e-mail já foram conferidos
 * no pedido (askStoreEntry). Com caso aberto, pausa, trava de pagamento, ou tirada antes pelo dono do Vitraa, espera
 * por ele. Devolve se entrou.
 */
export async function letStoreIn(storeId: string, now: Date): Promise<boolean> {
  const [entry, open, stopped, lock] = await Promise.all([
    db.courierStore.findUnique({ where: { storeId }, select: { pausedAt: true, pausedUntil: true } }),
    db.courierCase.count({ where: { storeId, target: { not: "COURIER" }, status: { not: "CLOSED" } } }),
    db.courierEvent.count({ where: { storeId, kind: "STORE_STOPPED" } }),
    storeUnpaidLock(storeId, now),
  ]);
  if (!entry || entry.pausedAt || (entry.pausedUntil && entry.pausedUntil > now) || open || stopped || lock) return false;
  return (await setStore(null, storeId, true)).ok;
}

/** `adminId` null = liberada sozinha */
async function setStore(adminId: string | null, storeId: string, on: boolean): Promise<Result> {
  const now = new Date();
  const r = await db.$transaction(async (tx): Promise<"none" | "same" | "changed"> => {
    const { count } = await tx.courierStore.updateMany({ where: { storeId, allowedAt: on ? null : { not: null } }, data: { allowedAt: on ? now : null } });
    if (!count) return (await tx.courierStore.count({ where: { storeId } })) ? "same" : "none";
    await tx.courierEvent.create({ data: { storeId, actorId: adminId, kind: on ? "STORE_ALLOWED" : "STORE_STOPPED", ...(adminId ? {} : { data: { origin: "AGENT" } }), createdAt: now } });
    return "changed";
  });
  if (r === "none") return no("Esta loja não pediu entrada na rede.", "NOT_FOUND");
  if (r === "changed" && on) announce({ kind: "STORE_ALLOWED", storeId });
  return { ok: true, message: on ? "Loja liberada." : "Loja fora da rede. Os contratos já fechados seguem até o fim." };
}
