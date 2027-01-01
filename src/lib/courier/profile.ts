import "server-only";
import { randomInt } from "node:crypto";
import type { CourierFileKind, CourierProfile, Prisma } from "@prisma/client";
import { z } from "zod";
import { dayStart, localDayKey } from "@/lib/dates";
import { db } from "@/lib/db";
import { documentError, validCnpj, validCpf } from "@/lib/document";
import { buttonEmail, sendEmail } from "@/lib/email";
import { parseMoney } from "@/lib/format";
import { COURIER_TERMS_VERSION } from "@/lib/legal";
import { normalizePixKey } from "@/lib/pix-key";
import { giveBackRateLimit, rateLimit, waitText } from "@/lib/rate-limit";
import { servedCityByName, servedCityBySlug } from "@/lib/served-cities";
import { siteUrl } from "@/lib/site";
import { storeZone } from "@/lib/store-zone";
import { onlyDigits, phoneDigits } from "@/lib/utils";
import { bikeText, splitBike } from "./bike-models";
import { BLOCKS, byPerson, canAskPerson, turnOf, turnsOf } from "./auto-check/state";
import { maskDoc } from "./contract";
import { FILE_FRESH_MS, lockProfile, nextSent, noLeak } from "./files";
import { inNetwork } from "./photo";
import { confirmedBy, network } from "./gate";
import { announce } from "./notify";
import { CHECKING_NOW, cleanPlate, courierView, dayText, isDayKey, itemState, MONEY_LIMITS, openAsks, reais, refusedText, screenOne, sentence } from "./rules";
import { awayLimits } from "./away-text";
import { cleanWeek } from "./week";
import { askField, MAX_FIXES, shownFiles, type AskView, type CheckProgress, type CheckView } from "./check-view";
import { courierSecretReady, cpfHash, emailCodeHash, open, seal } from "./secret";
import type { Fail, FixAsk, Items, ItemState, Mode, Result, Tx } from "./types";

/** Cadastro do motoboy, passo a passo, e a entrada da loja na rede. */

/**
 * Nome de cada campo cifrado do cadastro, para seal() e open(): com outro nome, o valor não abre.
 * O CPF de quem assina pela loja (CourierStore.signerCpfSealed) usa o mesmo nome do CPF do motoboy.
 */
export const SEALED = { cpf: "cpf", pix: "pix", reference: "reference", phoneCode: "phoneCode", emergency: "emergency" } as const;

/** cadastros esperando uma pessoa conferir (os que estão com o agente não contam); do sexto em diante, lista de aviso */
export const QUEUE_MAX = 5;
const DAY_SEC = 24 * 60 * 60;
/** o primeiro envio e cada correção que o agente pede */
const SENDS_PER_DAY = MAX_FIXES + 1;
const CODE_MINUTES = 15;
const CODE_TRIES = 5;

const no = (message: string, code: Fail["code"] = "NOT_ALLOWED"): Fail => ({ ok: false, message, code });
const NO_PROFILE = no("Comece seu cadastro primeiro.", "NOT_FOUND");
const OFF = no("A rede de motoboys está desligada agora.");
/** CPF repetido ou bloqueado: a mesma frase nos dois casos, aqui e na correção feita pelo dono (check.ts) */
export const CLASH = no("Não deu para concluir. Fale com a gente.");
const CLOSED_CITY = no("A rede ainda não abriu na sua cidade. Quer um aviso?");
const QUEUE_FULL = no("Estamos com muitos cadastros para conferir. Quer um aviso quando abrir?", "LIMIT");
const SIGNUP_PAUSED = no("Os cadastros novos estão parados agora. Quer um aviso quando abrir?", "LIMIT");
const RECHECK = "Vamos conferir a mudança. Enquanto isso, seu cadastro continua no ar.";

export const fieldsFail = (errors: Record<string, string[]>): Fail => ({ ok: false, message: "Confira os campos destacados.", errors });
/** só as mensagens: o que a pessoa digitou não volta */
export const zodFail = (e: z.ZodError): Fail => fieldsFail(z.flattenError(e).fieldErrors as Record<string, string[]>);
const itemsOf = (p: Pick<CourierProfile, "items">) => (p.items ?? {}) as Items;
const dateOf = (key: string) => new Date(`${key}T00:00:00.000Z`);
const keyOf = (d: Date | null) => d?.toISOString().slice(0, 10) ?? "";

/** 4 números: vai no papel da selfie. No banco, só cifrado */
const newPhoneCode = () => seal(String(randomInt(0, 10_000)).padStart(4, "0"), SEALED.phoneCode);
export const phoneCodeOf = (p: Pick<CourierProfile, "phoneCode">): string | null => open(p.phoneCode, SEALED.phoneCode);

/* ---------- campos ---------- */

const YES = ["on", "1", "true", "yes"];
const isYes = (v: unknown) => v === true || (typeof v === "string" && YES.includes(v));
/** pergunta que precisa de resposta: sim ou não */
const yesNo = z.unknown().refine((v) => typeof v === "boolean" || (typeof v === "string" && v !== ""), "Responda sim ou não.").transform(isYes);
const mustBox = (message: string) => z.unknown().refine(isYes, message);
const line = (max: number, min: number, message: string) =>
  z
    .string({ message })
    .transform((s) => s.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(min, message).max(max, `Use até ${max} letras.`));
/** vazio ou ausente = null; preenchido, vale a regra do campo */
const blankable = <T>(field: z.ZodType<T>) =>
  z
    .union([z.literal("").transform(() => null), z.null(), field])
    .optional()
    .transform((v) => v ?? null);
const phone = (message: string) => z.string({ message }).transform(phoneDigits).refine((d) => d.length === 10 || d.length === 11, message);
const cpf = z.string({ message: "Informe o CPF." }).transform(onlyDigits).refine((d) => d !== "", "Informe o CPF.").refine((d) => d === "" || validCpf(d), "Este CPF não existe. Confira os números.");
const legalName = line(120, 3, "Informe o nome completo, igual ao da CNH.")
  .refine((v) => v.includes(" "), "Informe o nome completo, igual ao da CNH.")
  // letra de outro alfabeto fica igual na tela e muda o nome no contrato
  .transform((v) => v.normalize("NFKC"))
  .refine((v) => /^[\p{Script=Latin}\p{M}'’ .-]+$/u.test(v), "Use só letras, como na CNH.");
/** ninguém se apresenta às lojas como o Vitraa nem como autoridade */
const posing = (name: string) => {
  const plain = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  return plain.replace(/[^a-z]/g, "").includes("vitraa") || /\b(suporte|admin\w*|oficial|policia\w*|detran)\b/.test(plain);
};
const publicName = line(40, 2, "Informe como quer ser chamado.").refine((v) => /^[\p{Script=Latin}\p{M}'’ .-]+$/u.test(v), "Use só letras.").refine((v) => !posing(v), "Use o seu nome ou apelido.");
/** o que só o dono do Vitraa corrige depois que a pessoa entrou; vazio = não mexe */
export const correctionSchema = z.object({ fullName: blankable(legalName), publicName: blankable(publicName), cpf: blankable(cpf), birth: blankable(z.string().max(20)) });
/** o registro diz de onde veio: declarado, não tem, não sabe */
const answer = z.enum(["DECLARED", "NO", "UNKNOWN"]).optional().catch("UNKNOWN").transform((v) => v ?? "UNKNOWN");
const money = (limit: { min: number; max: number }) =>
  z
    .string()
    .max(20)
    .optional()
    .transform((v) => (v?.trim() ? parseMoney(v) : null))
    .refine((v) => v === null || !Number.isNaN(v), "Valor inválido. Use o formato 12,50.")
    .refine((v) => v === null || Number.isNaN(v) || (v >= limit.min && v <= limit.max), `O valor vai de ${reais(limit.min)} a ${reais(limit.max)}.`);
const cities = z
  .union([z.string(), z.array(z.string()).max(20)])
  .optional()
  .transform((v) => [...new Set((Array.isArray(v) ? v : [v ?? ""]).filter(Boolean))])
  .refine((v) => v.every((slug) => servedCityBySlug(slug)), "Escolha cidades da lista.");

const partOne = z.object({
  birth: z.string({ message: "Informe a data de nascimento." }),
  catA: yesNo,
  twoYears: yesNo,
  ear: yesNo,
  expires: z.string({ message: "Informe a validade da CNH." }),
  citySlug: z.string({ message: "Escolha a cidade." }),
  /** endereço (slug) da loja que mandou o convite, do link /motoboys?loja=… */
  store: z.string().max(80).optional().catch(undefined),
});

/** Os campos da moto só são cobrados de quem tem moto; nome e CPF já guardados não precisam ser digitados de novo */
const partTwo = (o: { bike: boolean; hasName: boolean; hasCpf: boolean }) => {
  const off = z.unknown().optional().transform(() => null);
  return z.object({
    legalName: o.hasName ? blankable(legalName) : legalName,
    publicName,
    cpf: o.hasCpf ? blankable(cpf) : cpf,
    phone: phone("Informe o WhatsApp com DDD."),
    citySlug: blankable(z.string().refine((slug) => servedCityBySlug(slug) !== null, "Escolha a cidade.")),
    alsoCities: cities,
    meiCnpj: blankable(z.string().transform(onlyDigits).refine(validCnpj, "Este CNPJ não existe. Confira os números.")),
    hasBike: yesNo,
    bikeBrand: o.bike ? line(30, 2, "Escolha a marca da moto.") : off,
    bikeModel: o.bike ? line(40, 1, "Escolha o modelo da moto.") : off,
    bikeColor: o.bike ? line(30, 2, "Informe a cor da moto.") : off,
    bikeYear: o.bike ? blankable(z.coerce.number().int().min(1970, "Confira o ano.").max(new Date().getFullYear() + 1, "Confira o ano.")) : off,
    plate: o.bike ? z.string({ message: "Informe a placa." }).transform(cleanPlate).refine((v) => v !== null, "Confira a placa, ex.: ABC1D23.") : off,
    hasBag: yesNo,
    course: answer,
    redPlate: answer,
    inspection: answer,
    dailyFrom: money(MONEY_LIMITS.daily),
    deliveryFrom: money(MONEY_LIMITS.per),
  });
};

const boxesSchema = z.object({
  truth: mustBox("Confirme que os dados são verdadeiros."),
  documents: mustBox("Autorize a conferência automática dos documentos."),
  terms: mustBox("Aceite os termos e a privacidade."),
  /** COURIER_DUTY_TEXT, lido a cada envio; fica gravado com os termos (termsVersion, termsAt) */
  liability: mustBox("Leia e marque para continuar."),
});

/* ---------- vagas para conferir ---------- */

/** Cadastros novos que esperam uma pessoa */
export async function waitingCount(client: Tx, isTest: boolean, now = new Date()): Promise<number> {
  const list = await client.courierProfile.findMany({ where: { status: "PENDING", isTest }, select: { id: true, isTest: true, submittedAt: true } });
  return list.length - [...(await turnsOf(list, now, client)).values()].filter((t) => t.by === "AGENT").length;
}

/** Cadastro novo entra agora? Quem volta de um pedido de correção não passa por aqui */
async function signupClosed(net: { cities: string[]; signupPaused: boolean }, p: { citySlug: string; isTest: boolean }, client: Tx = db): Promise<Fail | null> {
  if (!net.cities.includes(p.citySlug)) return CLOSED_CITY;
  if (net.signupPaused) return SIGNUP_PAUSED;
  return (await waitingCount(client, p.isTest)) >= QUEUE_MAX ? QUEUE_FULL : null;
}

/** "Quer um aviso quando abrir?": guarda só a conta e a cidade, uma linha por pessoa */
export async function joinWaitlist(userId: string, citySlug: string, now: Date): Promise<Result> {
  if ((await network()).mode === "OFF") return OFF;
  if (!servedCityBySlug(citySlug)) return fieldsFail({ citySlug: ["Escolha a cidade."] });
  await db.$transaction([
    db.courierEvent.deleteMany({ where: { kind: "WAITLIST", actorId: userId } }),
    db.courierEvent.create({ data: { kind: "WAITLIST", actorId: userId, data: { citySlug }, createdAt: now } }),
  ]);
  return { ok: true, message: "Combinado. A gente avisa quando abrir." };
}

/* ---------- telas 1 e 2 ---------- */

/** Por que a pessoa não mexe no cadastro agora; null = pode. Quem já está na rede só muda a tela 2 */
function editProblem(p: CourierProfile, step: 1 | 2, now: Date): Fail | null {
  if (p.status === "DRAFT" || p.status === "FIX") return null;
  if (inNetwork(p, now)) return step === 2 ? null : no("Seu cadastro já está na rede. Para trocar a CNH ou a foto, mande o arquivo novo. Para mudar outros dados, fale com a gente.");
  return no(p.status === "PENDING" ? "Seu cadastro está em conferência. Espere a resposta para mudar alguma coisa." : courierView(p, now).text);
}

/** Trava, confere a situação e grava o que `change` devolver */
async function editProfile(userId: string, step: 1 | 2, now: Date, change: (p: CourierProfile) => Prisma.CourierProfileUpdateInput | Fail) {
  return noLeak("guardar cadastro", () =>
    db.$transaction(async (tx): Promise<Result<{ profileId: string; queued: boolean; member: boolean }>> => {
      const p = await lockProfile(tx, { userId });
      if (!p) return NO_PROFILE;
      const data = editProblem(p, step, now) ?? change(p);
      if ("ok" in data && data.ok === false) return data as Fail;
      await tx.courierProfile.update({ where: { id: p.id }, data: data as Prisma.CourierProfileUpdateInput });
      // corrigindo, um dado novo pede declaração nova: o reenvio sozinho (resendIfDone) não vale mais
      const typed = p.status === "FIX" ? typedOther(p, data as Record<string, unknown>) : [];
      // `who`: mudou de quem é a CNH, e não só um detalhe (held, em auto-check/state.ts)
      if (typed.length) await tx.courierEvent.create({ data: { profileId: p.id, actorId: userId, kind: "TYPED", createdAt: now, data: { who: typed.includes("cpfSealed") || typed.includes("birthDate") } } });
      return { ok: true, profileId: p.id, member: inNetwork(p, now), queued: Boolean((data as Prisma.CourierProfileUpdateInput).submittedAt) };
    }),
  );
}

/** Os campos que ele acabou de mudar, sem os valores. A cifra do CPF sai diferente a cada vez: compara o CPF aberto */
const typedOther = (p: CourierProfile, data: Record<string, unknown>): string[] => {
  const flat = (v: unknown) => JSON.stringify(v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) ? Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)) : (v ?? null));
  return Object.entries(data).filter(([k, v]) => (k === "phoneCode" ? false : k === "cpfSealed" ? open(v as string, SEALED.cpf) !== open(p.cpfSealed, SEALED.cpf) : flat(v) !== flat(p[k as keyof CourierProfile]))).map(([k]) => k);
};

/** Loja liberada que mandou o convite. Quem vem por loja de teste vira motoboy de teste: um mundo não vê o outro */
const inviter = (slug: string | undefined) =>
  slug ? db.store.findFirst({ where: { slug, deletedAt: null, status: "ACTIVE", courierEntry: { allowedAt: { not: null } } }, select: { id: true, isTest: true } }) : null;

async function saveOne(userId: string, input: unknown, now: Date): Promise<Result<{ profileId: string }>> {
  const parsed = partOne.safeParse(input);
  if (!parsed.success) return zodFail(parsed.error);
  const f = parsed.data;
  const exists = (await db.courierProfile.count({ where: { userId } })) > 0;
  const can = screenOne(f, now);
  if (!can.ok) return { ...can, message: refusedText(can.message, exists) };
  const net = await network();
  const base = { birthDate: dateOf(f.birth), cnhExpires: dateOf(f.expires), citySlug: f.citySlug };
  const declared: Items = { catA: "DECLARED", ear: "DECLARED" };
  if (!exists) {
    const from = await inviter(f.store);
    const isTest = from?.isTest ?? false;
    const closed = await signupClosed(net, { citySlug: f.citySlug, isTest });
    if (closed) return closed;
    // dois toques juntos: a conta só tem um cadastro, o segundo não cria nada e segue para atualizar
    await noLeak("começar cadastro", () =>
      db.courierProfile.createMany({ data: [{ userId, ...base, items: declared, invitedById: from?.id ?? null, isTest, phoneCode: newPhoneCode() }], skipDuplicates: true }),
    );
  } else if (!net.cities.includes(f.citySlug)) return CLOSED_CITY;
  const r = await editProfile(userId, 1, now, (p) => ({
    ...base,
    alsoCities: p.alsoCities.filter((c) => c !== f.citySlug),
    items: { ...itemsOf(p), ...declared },
    ...(p.phoneCode ? {} : { phoneCode: newPhoneCode() }),
  }));
  return r.ok ? { ok: true, profileId: r.profileId } : r;
}

/** Item que o dono do Vitraa já conferiu continua conferido se a resposta não mudou */
const kept = (before: ItemState, now: ItemState): ItemState => (before === "CHECKED" && now === "DECLARED" ? "CHECKED" : now);

async function saveTwo(userId: string, input: unknown, now: Date): Promise<Result<{ profileId: string }>> {
  const saved = await db.courierProfile.findUnique({ where: { userId } });
  if (!saved) return NO_PROFILE;
  const raw = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const parsed = partTwo({ bike: isYes(raw.hasBike), hasName: saved.legalName !== "", hasCpf: saved.cpfSealed !== null }).safeParse(input);
  if (!parsed.success) return zodFail(parsed.error);
  const f = parsed.data;
  const { cities: openCities } = await network();
  if (f.citySlug && f.citySlug !== saved.citySlug && !openCities.includes(f.citySlug)) return fieldsFail({ citySlug: [CLOSED_CITY.message] });
  const r = await editProfile(userId, 2, now, (p) => {
    const member = inNetwork(p, now);
    const old = itemsOf(p);
    if (member) {
      const fixed = "Só o Vitraa muda isto. Fale com a gente.";
      const changed: Record<string, string[]> = {};
      if (f.legalName && f.legalName !== p.legalName) changed.legalName = [fixed];
      // é o nome que a loja vê na porta, ao lado da foto que já foi conferida
      if (f.publicName !== p.publicName) changed.publicName = [fixed];
      if (f.cpf && f.cpf !== open(p.cpfSealed, SEALED.cpf)) changed.cpf = [fixed];
      if (Object.keys(changed).length) return fieldsFail(changed);
    }
    const newPhone = f.phone !== p.phone;
    const bikeModel = f.hasBike ? bikeText(f.bikeBrand ?? "", f.bikeModel ?? "") : "";
    // completar a marca de um cadastro de antes das listas não é trocar de moto
    const before = splitBike(p.bikeModel);
    const newBike = f.hasBike && (f.plate !== p.plate || bikeModel !== bikeText(before.brand, before.model) || f.bikeColor !== p.bikeColor);
    const items: Items = { ...old, course: kept(itemState(old, "course"), f.course) };
    delete items.plate;
    delete items.redPlate;
    delete items.inspection;
    if (f.hasBike) {
      // outra moto: o que foi conferido era da anterior
      const was = (k: "plate" | "redPlate" | "inspection") => (newBike ? "UNKNOWN" : itemState(old, k));
      Object.assign(items, { plate: kept(was("plate"), "DECLARED"), redPlate: kept(was("redPlate"), f.redPlate), inspection: kept(was("inspection"), f.inspection) });
    }
    if (member && newPhone) items.phone = "DECLARED";
    const citySlug = f.citySlug ?? p.citySlug;
    return {
      publicName: f.publicName, phone: f.phone, citySlug, alsoCities: f.alsoCities.filter((c) => c !== citySlug), meiCnpj: f.meiCnpj,
      hasBike: f.hasBike, bikeModel, bikeColor: f.bikeColor ?? "", bikeYear: f.bikeYear, plate: f.plate, hasBag: f.hasBag, dailyFrom: f.dailyFrom, deliveryFrom: f.deliveryFrom, items,
      ...(f.legalName && !member ? { legalName: f.legalName } : {}),
      ...(f.cpf && !member ? { cpfSealed: seal(f.cpf, SEALED.cpf) } : {}),
      // telefone e moto trocados ficam como "ele declarou": sem arquivo novo não há o que conferir
      ...(member && newPhone ? { phoneOkAt: null } : {}),
      // com algo já na fila, a conferência recomeça com os dados de agora
      ...(member && newBike && p.submittedAt ? { submittedAt: nextSent(p.submittedAt, now) } : {}),
    };
  });
  if (!r.ok) return r;
  if (r.queued) announce({ kind: "PROFILE_SENT", profileId: r.profileId });
  return { ok: true, profileId: r.profileId, ...(r.queued ? { message: RECHECK } : {}) };
}

/** Telas 1 e 2. A 1 confere as regras antes de gravar qualquer coisa; a 3 é de arquivos (files.ts) */
export async function savePart(userId: string, step: 1 | 2, input: unknown, now: Date): Promise<Result<{ profileId: string }>> {
  if ((await network()).mode === "OFF") return OFF;
  return step === 1 ? saveOne(userId, input, now) : saveTwo(userId, input, now);
}

/* ---------- código do e-mail ---------- */

/** Código de 6 números por e-mail, uma vez por conta. Google e Apple já valem. Serve ao motoboy e ao dono da loja */
export async function sendEmailCode(userId: string): Promise<Result> {
  if (!courierSecretReady()) return OFF;
  if (await confirmedBy(userId)) return { ok: true, message: "Seu e-mail já está confirmado." };
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true, active: true } });
  if (!user?.active) return no("Conta não encontrada.", "NOT_FOUND");
  const limit = await rateLimit(`courier-code-send:${userId}`, 5, 60 * 60);
  if (!limit.ok) return no(`Você já pediu vários códigos. Tente de novo ${waitText(limit.retryAfterSec)}.`, "LIMIT");
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const mine = { userId, type: "EMAIL_CODE" };
  // apaga os anteriores em vez de marcar como usados: o código é curto e pode sair igual a um antigo
  await db.$transaction([
    db.authToken.deleteMany({ where: mine }),
    db.authToken.create({ data: { ...mine, tokenHash: emailCodeHash(userId, code), expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) } }),
  ]);
  const mail = buttonEmail({
    title: "Confirme seu e-mail",
    intro: `Seu código é ${code}. Digite na tela do Vitraa. Ele vale por ${CODE_MINUTES} minutos.`,
    button: "Abrir o Vitraa",
    url: siteUrl(),
    outro: "Não passe este código para ninguém. Se não foi você que pediu, ignore este e-mail.",
    eyebrow: "Sua conta",
    preheader: "O código para confirmar seu e-mail está aqui dentro.",
  });
  if (await sendEmail(user.email, "Seu código do Vitraa", mail.html, mail.text)) return { ok: true, message: "Mandamos um código de 6 números para o seu e-mail." };
  await db.authToken.deleteMany({ where: mine });
  return { ok: false, message: "Não deu para mandar o e-mail agora. Tente de novo em instantes." };
}

export async function confirmEmailCode(userId: string, code: string): Promise<Result> {
  const done: Result = { ok: true, message: "E-mail confirmado." };
  if (!courierSecretReady()) return OFF;
  if (await confirmedBy(userId)) return done;
  const digits = onlyDigits(typeof code === "string" ? code : "");
  if (digits.length !== 6) return fieldsFail({ code: ["Digite os 6 números do código."] });
  const token = await db.authToken.findFirst({ where: { userId, type: "EMAIL_CODE", usedAt: null, expiresAt: { gt: new Date() } } });
  // o outro toque pode ter confirmado entre a primeira conferência e esta
  if (!token) return (await confirmedBy(userId)) ? done : no("Este código venceu. Peça outro.", "EXPIRED");
  // conta antes de olhar: acertar na sexta tentativa não vale
  if (!(await rateLimit(`courier-code-try:${token.id}`, CODE_TRIES, CODE_MINUTES * 60)).ok) return no("Muitas tentativas. Peça outro código.", "LIMIT");
  if (token.tokenHash !== emailCodeHash(userId, digits)) return fieldsFail({ code: ["Código errado. Confira o e-mail mais novo."] });
  const now = new Date();
  await db.$transaction([
    db.authToken.updateMany({ where: { id: token.id }, data: { usedAt: now } }),
    db.user.updateMany({ where: { id: userId, emailConfirmedAt: null }, data: { emailConfirmedAt: now } }),
  ]);
  return done;
}

/* ---------- envio para a conferência ---------- */

const RESEND: Record<CourierFileKind, string> = {
  CNH: "a foto da CNH", CNH_BACK: "a foto do verso da CNH", SELFIE: "a selfie", PHOTO: "a foto do perfil", PHOTO_NEW: "a foto do perfil", COURSE: "o certificado do curso", BIKE_DOC: "o documento da moto",
};
/** Decisão do dono: no cadastro, só a CNH. O resto é opcional ou só quando a conferência pede */
const LICENSE: CourierFileKind[] = ["CNH", "CNH_BACK"];
const stale = (now: Date) => new Date(now.getTime() - FILE_FRESH_MS);

/** O que falta para enviar, por campo. Curso, placa vermelha e vistoria nunca entram aqui: não impedem ninguém */
async function submitErrors(client: Tx, p: CourierProfile, now: Date): Promise<Record<string, string[]>> {
  const e: Record<string, string[]> = {};
  if (!p.legalName) e.legalName = ["Informe o nome completo, igual ao da CNH."];
  if (!p.publicName) e.publicName = ["Informe como quer ser chamado."];
  if (!open(p.cpfSealed, SEALED.cpf)) e.cpf = ["Informe o CPF."];
  if (!p.phone) e.phone = ["Informe o WhatsApp com DDD."];
  const today = localDayKey(now, storeZone(servedCityBySlug(p.citySlug)?.uf));
  if (!isDayKey(keyOf(p.birthDate))) e.birth = ["Informe a data de nascimento."];
  if (keyOf(p.cnhExpires) < today) e.expires = ["Sua CNH está vencida. Corrija a validade ou renove."];
  const files = await client.courierFile.findMany({ where: { profileId: p.id }, select: { kind: true, createdAt: true } });
  if (!files.some((f) => f.kind === "CNH")) e.CNH = ["Mande a CNH."];
  // o que não é obrigatório e passou do prazo não segura ninguém: sai no envio
  for (const f of files)
    if (LICENSE.includes(f.kind) && f.createdAt < stale(now)) e[f.kind] = [`Mande de novo ${RESEND[f.kind]}: ${/^o /.test(RESEND[f.kind]) ? "o anterior está perto de ser apagado" : "a anterior está perto de ser apagada"}.`];
  return e;
}

/** Manda para a conferência. Só aqui o CPF fica reservado */
/** um envio por vez: o limite da fila e o CPF repetido são conferidos sem corrida. Antes da trava do cadastro */
export const oneByOne = (tx: Tx) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('courier-submit'))`;

/** Por que este CPF não pode ser usado por este cadastro; null = pode */
export async function cpfProblem(tx: Tx, hash: string, profileId: string, now: Date): Promise<"BANNED" | "TAKEN" | null> {
  if (await tx.courierBan.count({ where: { cpfHash: hash, until: { gt: now }, ...BLOCKS } })) return "BANNED";
  return (await tx.courierProfile.count({ where: { cpfHash: hash, id: { not: profileId } } })) ? "TAKEN" : null;
}

export const submitProfile = (userId: string, input: unknown, ip: string, now: Date): Promise<Result> => send(userId, { boxes: input }, ip, now);

/**
 * Correção só de arquivos, e ele acabou de mandar o último: o cadastro volta para a conferência sozinho, pelo mesmo
 * caminho e com as mesmas travas do botão. No lugar das caixas, vale o aceite que ele já deu, se a versão ainda é a
 * de agora e nenhum dado digitado mudou. Qualquer dúvida, não envia e fica o botão. true = está enviado.
 */
export async function resendIfDone(profileId: string, ip: string, now: Date): Promise<boolean> {
  const p = await db.courierProfile.findUnique({ where: { id: profileId } });
  // o outro arquivo, que chegou junto, já enviou
  if (p?.status === "PENDING") return true;
  return p !== null && (await onlyFiles(db, p)) && (await send(p.userId, "AGAIN", ip, now)).ok;
}

/** A última resposta foi do agente, só pediu arquivos, e todos já chegaram de novo */
async function onlyFiles(client: Tx, p: CourierProfile): Promise<boolean> {
  if (p.status !== "FIX" || p.submittedAt || p.termsVersion !== COURIER_TERMS_VERSION || !p.termsAt) return false;
  // sob suspeita, reaberto por uma pessoa ou com pedido de uma pessoa: só pelo botão
  if (await byPerson(p.id, client)) return false;
  const last = await client.courierEvent.findFirst({ where: { profileId: p.id, kind: { in: ["CHECK", "TYPED"] } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { kind: true, data: true, createdAt: true } });
  const d = (last?.kind === "CHECK" ? last.data : null) as { origin?: string; action?: string; first?: boolean; asks?: FixAsk[] } | null;
  if (!last || d?.origin !== "AGENT" || d.action !== "FIX" || !d.first || !d.asks?.length || d.asks.map((a) => a.text).join(" ") !== p.statusReason) return false;
  const files = await client.courierFile.findMany({ where: { profileId: p.id, createdAt: { gte: last.createdAt } }, select: { kind: true, type: true } });
  // o PDF do app já traz o verso
  const pdf = files.some((f) => f.kind === "CNH" && f.type === "application/pdf");
  return d.asks.every((a) => a.files.length > 0 && !askField(a) && a.files.every((k) => files.some((f) => f.kind === k) || (k === "CNH_BACK" && pdf && a.files.includes("CNH"))));
}

/** `AGAIN`: reenvio sozinho; senão, as caixas que ele marcou agora */
async function send(userId: string, by: "AGAIN" | { boxes: unknown }, ip: string, now: Date): Promise<Result> {
  const auto = by === "AGAIN";
  const net = await network();
  if (net.mode === "OFF") return OFF;
  const first = await db.courierProfile.findUnique({ where: { userId } });
  if (!first) return NO_PROFILE;
  const sent = async (): Promise<Result> => {
    const p = await db.courierProfile.findUniqueOrThrow({ where: { id: first.id } });
    return { ok: true, message: (await situationOf(p, now)).text };
  };
  if (first.status === "PENDING") return sent();
  const canSend = (p: CourierProfile) => p.status === "DRAFT" || p.status === "FIX";
  if (!canSend(first)) return no(courierView(first, now).text);

  const boxes = by === "AGAIN" ? null : boxesSchema.safeParse(by.boxes);
  const errors = { ...(!boxes || boxes.success ? {} : z.flattenError(boxes.error).fieldErrors), ...(await submitErrors(db, first, now)) } as Record<string, string[]>;
  if (!(await confirmedBy(userId))) errors.email = ["Confirme seu e-mail com o código."];
  if (Object.keys(errors).length) return { ...fieldsFail(errors), message: "Falta completar o cadastro. Confira o que está marcado." };

  // por conta e por aparelho: ninguém descobre CPFs tentando um atrás do outro
  const quota = [`courier-submit:${userId}`, `courier-submit-ip:${ip}`];
  for (const key of quota) {
    const limit = await rateLimit(key, SENDS_PER_DAY, DAY_SEC);
    if (!limit.ok) return no("Você já tentou enviar várias vezes hoje. Tente de novo amanhã ou fale com a gente.", "LIMIT");
  }
  type Step = { ok: true; sent: boolean } | { ok: false; fail: Fail; banned?: boolean };
  const r = await noLeak("envio do cadastro", () =>
    db.$transaction(async (tx): Promise<Step> => {
      await oneByOne(tx);
      const p = await lockProfile(tx, { userId });
      if (!p) return { ok: false, fail: NO_PROFILE };
      if (p.status === "PENDING") return { ok: true, sent: false };
      if (!canSend(p)) return { ok: false, fail: no(courierView(p, now).text) };
      // de novo, com a trava: pediram uma pessoa ou mudaram um dado enquanto isso
      if (auto && !(await onlyFiles(tx, p))) return { ok: false, fail: no(courierView(p, now).text, "STALE") };
      const late = await submitErrors(tx, p, now);
      if (Object.keys(late).length) return { ok: false, fail: fieldsFail(late) };
      const closed = p.status === "DRAFT" ? await signupClosed(net, p, tx) : null;
      if (closed) return { ok: false, fail: { ...closed, message: `${closed.message} Peça na página inicial dos motoboys.` } };
      const hash = cpfHash(open(p.cpfSealed, SEALED.cpf)!);
      const problem = await cpfProblem(tx, hash, p.id, now);
      if (problem) return { ok: false, fail: CLASH, banned: problem === "BANNED" };
      await tx.courierFile.deleteMany({ where: { profileId: p.id, kind: { notIn: LICENSE }, createdAt: { lt: stale(now) } } });
      const { face: _, ...declared } = itemsOf(p);
      const face = (await tx.courierFile.count({ where: { profileId: p.id, kind: { in: ["SELFIE", "PHOTO"] } } })) > 0;
      const items: Items = { ...declared, cpf: "DECLARED", cnh: "DECLARED", ...(face ? { face: "DECLARED" as const } : {}), phone: "DECLARED" };
      await tx.courierProfile.update({
        where: { id: p.id },
        data: { status: "PENDING", statusReason: "", statusUntil: null, submittedAt: now, cpfHash: hash, items, ...(auto ? {} : { termsVersion: COURIER_TERMS_VERSION, termsAt: now }), ...(p.phoneCode ? {} : { phoneCode: newPhoneCode() }) },
      });
      await tx.courierEvent.create({ data: { profileId: p.id, actorId: userId, kind: "SENT", createdAt: now, ...(auto ? { data: { auto: true } } : {}) } });
      return { ok: true, sent: true };
    }),
  );
  // não enviou nada (outro toque chegou antes, ou algo mudou no meio): a vez volta. A do CPF recusado não, senão dava para testar vários
  if (r.ok ? !r.sent : r.fail !== CLASH) for (const key of quota) await giveBackRateLimit(key);
  if (r.ok) {
    if (r.sent) announce({ kind: "PROFILE_SENT", profileId: first.id });
    return sent();
  }
  if (r.fail === CLASH) {
    // a pessoa lê sempre a mesma frase; só o dono do Vitraa fica sabendo qual foi o caso
    await db.courierEvent.create({ data: { profileId: first.id, actorId: userId, kind: "CPF_CLASH", data: { banned: r.banned ?? false }, createdAt: now } });
    announce({ kind: "CPF_CLASH", profileId: first.id });
  }
  return r.fail;
}

/* ---------- a tela do cadastro ---------- */

/** O que a última resposta pediu, frase por frase. O registro só vale se é dele o texto que está no cadastro (reabertura e faxina escrevem outro) */
async function asksOf(p: CourierProfile, now: Date): Promise<FixAsk[]> {
  const last = await db.courierEvent.findFirst({ where: { profileId: p.id, kind: "CHECK" }, orderBy: { createdAt: "desc" }, select: { data: true } });
  const asks = (last?.data as { asks?: FixAsk[] } | undefined)?.asks ?? [];
  const same = asks.length > 0 && asks.map((a) => a.text).join(" ") === p.statusReason;
  return same ? asks.map((a) => ({ ...a, text: sentence(a.text) })) : [{ text: courierView(p, now).text, files: [] }];
}
const ALL_SENT = "Você já mandou de novo o que pedimos. Falta enviar o cadastro.";

/**
 * A situação como ele lê. Com o agente, a resposta sai em minutos; com uma pessoa, em dias. Na correção, o texto só
 * traz o que ainda falta (o arquivo ruim é apagado na hora: se há um, é o novo). `answered`: já mandou tudo o que pedimos.
 */
export async function situationOf(p: CourierProfile, now: Date): Promise<ReturnType<typeof courierView> & { soon: boolean; asks: FixAsk[]; answered: boolean }> {
  if (p.status === "FIX") {
    const [asks, files] = await Promise.all([asksOf(p, now), db.courierFile.findMany({ where: { profileId: p.id }, select: { kind: true } })]);
    const left = openAsks(asks, files.map((f) => f.kind));
    const view = courierView(p, now);
    return { ...view, ...(left.length ? { text: left.map((a) => a.text).join(" ") } : { title: "Falta enviar", text: ALL_SENT }), soon: false, asks, answered: !left.length };
  }
  const soon = p.submittedAt !== null && (await turnOf(p, now))?.by === "AGENT";
  const view = courierView(p, now);
  return { ...view, ...(soon && view.key === "PENDING" ? { text: CHECKING_NOW } : {}), soon, asks: [], answered: false };
}

/** Em que pé está o que ele mandou; null = nada em conferência */
export async function checkOf(p: CourierProfile, now: Date): Promise<(CheckView & { due: boolean }) | null> {
  if (!p.submittedAt || !(p.status === "PENDING" || inNetwork(p, now))) return null;
  const [turn, files] = await Promise.all([
    turnOf(p, now),
    // de quem já está na rede, a foto que está no ar não faz parte do envio
    db.courierFile.findMany({ where: { profileId: p.id, ...(p.status === "PENDING" ? {} : { kind: { not: "PHOTO" as const } }) }, select: { kind: true } }),
  ]);
  const stage = turn?.by !== "AGENT" ? "PERSON" : turn.running ? "READING" : turn.tries || turn.waited ? "AGAIN" : "SENT";
  return { stage, since: p.submittedAt.toISOString(), files: shownFiles(files.map((f) => f.kind)), due: turn?.by === "AGENT" && !turn.running && now.getTime() >= turn.nextAt };
}

/** O que falta corrigir, com o passo do cadastro de cada dado digitado. [] = nada pedido, ou tudo já mandado */
export async function asksView(p: CourierProfile, now: Date): Promise<AskView[]> {
  const withField = (list: FixAsk[]) => list.map((a) => ({ text: a.text, files: shownFiles(a.files), field: askField(a) }));
  if (p.status === "FIX") {
    const [asks, files] = await Promise.all([asksOf(p, now), db.courierFile.findMany({ where: { profileId: p.id }, select: { kind: true } })]);
    return withField(openAsks(asks, files.map((f) => f.kind)));
  }
  // na rede: o que ele mandar de novo já volta para a conferência, então tudo o que foi pedido ainda falta
  const text = await changeAnswerOf(p, now);
  if (!text) return [];
  const asks = await asksOf({ ...p, statusReason: text }, now);
  return withField(asks.some((a) => a.files.length) ? asks : [{ text: sentence(text), files: [] }]);
}

/** O andamento, para a tela perguntar de tempos em tempos; null = sem cadastro */
export async function checkProgress(userId: string, now: Date): Promise<CheckProgress | null> {
  const p = await db.courierProfile.findUnique({ where: { userId } });
  if (!p) return null;
  const check = await checkOf(p, now);
  return { stage: check?.stage ?? null, situation: courierView(p, now).key, due: check?.due ?? false };
}

/** A decisão anterior pode ter apagado o código, e a selfie nova precisa dele */
export async function withPhoneCode<T extends CourierProfile>(p: T): Promise<T> {
  if (p.phoneCode || (p.status !== "DRAFT" && p.status !== "FIX") || !courierSecretReady()) return p;
  await db.courierProfile.updateMany({ where: { id: p.id, phoneCode: null }, data: { phoneCode: newPhoneCode() } });
  return { ...p, phoneCode: (await db.courierProfile.findUnique({ where: { id: p.id }, select: { phoneCode: true } }))?.phoneCode ?? null };
}

export type SignupView = {
  mode: Mode;
  cities: string[];
  /** por que um cadastro novo não começa agora; null = começa. A cidade é conferida na tela 1 */
  closed: string | null;
  emailConfirmed: boolean;
  profile: null | {
    id: string; key: string; title: string; text: string; canAccept: boolean;
    /** o agente está conferindo agora: a tela se atualiza sozinha */
    soon: boolean;
    /** a última resposta foi automática e ele pode pedir que uma pessoa confira a próxima */
    canAskPerson: boolean;
    /** o que a correção pediu, com os arquivos que respondem a cada frase */
    asks: FixAsk[];
    /** o próximo envio é conferido por uma pessoa, e o agente não lê */
    byPerson: boolean;
    /** já está na rede e uma mudança espera conferência */
    checking: boolean;
    /** já está na rede e a última mudança não passou, ou os documentos venceram na fila: o que ele precisa ler */
    changeAnswer: string | null;
    birth: string; expires: string; citySlug: string; items: Items;
    legalName: string; publicName: string; cpf: string; phone: string; alsoCities: string[]; meiCnpj: string;
    hasBike: boolean; bikeModel: string; bikeColor: string; bikeYear: number | null; plate: string; hasBag: boolean; dailyFrom: number | null; deliveryFrom: number | null;
    phoneCode: string | null; available: boolean;
    files: { kind: CourierFileKind; size: number; at: string }[];
  };
};

/**
 * O que quem já está na rede precisa ler sobre a última mudança que mandou: recusada, com o motivo, ou apagada
 * antes de alguém conferir. null = nada. Também na aba Perfil (queries-courier.ts)
 */
export async function changeAnswerOf(p: CourierProfile, now: Date): Promise<string | null> {
  if (p.submittedAt || !inNetwork(p, now)) return null;
  // a faxina escreve aqui quando apaga documentos que ninguém conferiu a tempo
  if (p.status === "APPROVED" && p.statusReason) return p.statusReason;
  // a resposta sobre uma mudança não muda a situação dele: fica só no registro da conferência
  const last = await db.courierEvent.findFirst({ where: { profileId: p.id, kind: "CHECK" }, orderBy: { createdAt: "desc" }, select: { data: true } });
  const answer = last?.data as { action?: string; reason?: string } | undefined;
  return (answer && answer.action !== "APPROVE" && answer.reason) || null;
}

/** "Quero que uma pessoa confira" aparece: só fora da fila, e só depois de um pedido de correção do agente (check.ts) */
export const askable = async (p: Pick<CourierProfile, "id" | "submittedAt">): Promise<boolean> => p.submittedAt === null && canAskPerson(p.id);

/** O que já foi feito, para continuar de onde parou. O CPF volta encoberto; nenhum campo cifrado sai daqui */
export async function signupView(userId: string, now: Date): Promise<SignupView> {
  const net = await network();
  const [found, confirmed] = await Promise.all([db.courierProfile.findUnique({ where: { userId }, include: { files: { select: { kind: true, size: true, createdAt: true } } } }), confirmedBy(userId)]);
  const base = { mode: net.mode, cities: net.cities, emailConfirmed: confirmed !== null };
  if (!found) {
    const full = net.signupPaused ? SIGNUP_PAUSED : (await waitingCount(db, false)) >= QUEUE_MAX ? QUEUE_FULL : null;
    return { ...base, closed: net.mode === "OFF" ? OFF.message : (full?.message ?? null), profile: null };
  }
  const p = await withPhoneCode(found);
  const savedCpf = open(p.cpfSealed, SEALED.cpf);
  const member = inNetwork(p, now);
  return {
    ...base,
    // quem começou e ainda não mandou também espera a rede abrir: a página inicial oferece o aviso
    closed: p.status === "DRAFT" ? ((await signupClosed(net, p))?.message ?? null) : null,
    profile: {
      id: p.id, ...(await situationOf(p, now)), canAskPerson: await askable(p), byPerson: await byPerson(p.id), checking: member && p.submittedAt !== null, changeAnswer: await changeAnswerOf(p, now),
      birth: keyOf(p.birthDate), expires: keyOf(p.cnhExpires), citySlug: p.citySlug, items: itemsOf(p),
      legalName: p.legalName, publicName: p.publicName, cpf: savedCpf ? maskDoc(savedCpf) : "", phone: p.phone ?? "", alsoCities: p.alsoCities, meiCnpj: p.meiCnpj ?? "",
      hasBike: p.hasBike, bikeModel: p.bikeModel, bikeColor: p.bikeColor, bikeYear: p.bikeYear, plate: p.plate ?? "", hasBag: p.hasBag, dailyFrom: p.dailyFrom, deliveryFrom: p.deliveryFrom,
      phoneCode: phoneCodeOf(p), available: p.available,
      files: p.files.map((f) => ({ kind: f.kind, size: f.size, at: f.createdAt.toISOString() })),
    },
  };
}

/* ---------- depois de entrar ---------- */

/** Escolha dele: só tira ou põe na lista */
export async function setAvailable(userId: string, on: boolean): Promise<Result> {
  const { count } = await db.courierProfile.updateMany({ where: { userId }, data: { available: on === true, awayUntil: null } });
  return count ? { ok: true, message: on ? "Você aparece na lista das lojas." : "Você saiu da lista das lojas. Seus combinados continuam." } : NO_PROFILE;
}

/** Folga com data de volta ("2027-01-12"): até lá é como desligar "Disponível" */
export async function setAway(userId: string, day: string, now = new Date()): Promise<Result> {
  const p = await db.courierProfile.findUnique({ where: { userId }, select: { citySlug: true } });
  if (!p) return NO_PROFILE;
  const tz = storeZone(servedCityBySlug(p.citySlug)?.uf);
  const { min, max } = awayLimits(now, tz);
  if (!isDayKey(day) || day < min || day > max) return no("Escolha um dia de amanhã até 90 dias.");
  await db.courierProfile.updateMany({ where: { userId }, data: { available: true, awayUntil: dayStart(day, tz) } });
  return { ok: true, message: `Folga marcada. Você volta para a lista em ${dayText(day)}.` };
}

/** Meus dias e horários: escolhe de quais vagas vem aviso e o que a loja lê no cartão. Não muda combinado nenhum */
export async function setWeek(userId: string, input: unknown): Promise<Result> {
  const week = cleanWeek(input);
  const { count } = await db.courierProfile.updateMany({ where: { userId }, data: { week } });
  return count ? { ok: true, message: week.length ? "Dias e horários salvos." : "Sem dias marcados: você recebe o aviso de todas as vagas." } : NO_PROFILE;
}

/** Funciona com a rede desligada: quem já trabalhou precisa receber. A loja vê a data da troca no acerto */
export async function setPix(userId: string, key: string): Promise<Result> {
  if (!courierSecretReady()) return OFF;
  const pix = normalizePixKey(typeof key === "string" ? key : "");
  if (!pix.ok) return fieldsFail({ pix: [pix.error] });
  const limit = await rateLimit(`courier-pix:${userId}`, 10, DAY_SEC);
  if (!limit.ok) return no("Você já trocou a chave várias vezes hoje. Tente de novo amanhã.", "LIMIT");
  const r = await noLeak("guardar Pix", () =>
    db.$transaction(async (tx) => {
      const p = await lockProfile(tx, { userId });
      if (!p) return null;
      const before = open(p.pixSealed, SEALED.pix);
      if (before === pix.key) return { id: p.id, changed: false };
      await tx.courierProfile.update({ where: { id: p.id }, data: { pixSealed: seal(pix.key, SEALED.pix), ...(p.pixSealed ? { pixChangedAt: new Date() } : {}) } });
      return { id: p.id, changed: p.pixSealed !== null };
    }),
  );
  if (!r) return NO_PROFILE;
  if (r.changed) announce({ kind: "PIX_CHANGED", profileId: r.id });
  return { ok: true, message: "Chave Pix guardada." };
}

/* ---------- entrada da loja ---------- */

const entrySchema = z.object({
  signerName: line(120, 3, "Informe o nome completo de quem assina.").refine((v) => v.includes(" "), "Informe o nome completo de quem assina."),
  signerCpf: cpf,
  terms: mustBox("Aceite os termos da rede."),
});

/** "Quero usar a rede": quem chama já conferiu que userId é o dono de storeId */
export async function askStoreEntry(storeId: string, userId: string, input: unknown): Promise<Result> {
  const net = await network();
  if (net.mode === "OFF") return OFF;
  const s = await db.store.findUnique({ where: { id: storeId }, include: { courierEntry: true } });
  if (!s || s.ownerId !== userId) return no("Loja não encontrada.", "NOT_FOUND");
  if (s.deletedAt || s.status === "DELETED") return no("Esta loja saiu do Vitraa.");
  if (s.status === "SUSPENDED") return no("Esta loja está suspensa no Vitraa.");
  if (s.status !== "ACTIVE") return no("Sua loja ainda não foi liberada no Vitraa.");
  if (!s.document || documentError(s.document)) return no("Falta o CPF ou CNPJ da loja. Preencha em Minha loja.");
  if (!s.address.trim()) return no("Falta o endereço da loja. Preencha em Minha loja.");
  if (!s.whatsapp?.trim()) return no("Falta o WhatsApp da loja. Preencha em Minha loja.");
  const city = servedCityByName(s.city, s.state);
  if (!city || !net.cities.includes(city.slug)) return no(`A rede de motoboys ainda não abriu em ${s.city}.`);
  const parsed = entrySchema.safeParse(input);
  if (!parsed.success) return zodFail(parsed.error);
  if (!(await confirmedBy(userId))) return fieldsFail({ email: ["Confirme seu e-mail com o código."] });
  const limit = await rateLimit(`courier-entry:${storeId}`, 10, DAY_SEC);
  if (!limit.ok) return no("Você já mandou este pedido várias vezes hoje. Tente de novo amanhã.", "LIMIT");

  const now = new Date();
  const data = { signerName: parsed.data.signerName, signerCpfSealed: seal(parsed.data.signerCpf, SEALED.cpf), termsVersion: COURIER_TERMS_VERSION };
  const { count } = await noLeak("entrada da loja", () => db.courierStore.createMany({ data: [{ storeId, ...data, askedAt: now }], skipDuplicates: true }));
  // pedido repetido corrige quem assina; só volta a avisar o dono do Vitraa no dia seguinte
  const again = count
    ? { count: 0 }
    : await noLeak("entrada da loja", () => db.courierStore.updateMany({ where: { storeId, allowedAt: null, askedAt: { lt: new Date(now.getTime() - DAY_SEC * 1000) } }, data: { ...data, askedAt: now } }));
  if (!count && !again.count) await noLeak("entrada da loja", () => db.courierStore.updateMany({ where: { storeId }, data }));
  if (count || again.count) {
    // import tardio: check.ts já importa este arquivo
    const { letStoreIn } = await import("./check");
    if (await letStoreIn(storeId, now)) return { ok: true, message: "Loja liberada. Você já pode chamar motoboy." };
    announce({ kind: "STORE_ASKED", storeId });
  }
  return { ok: true, message: s.courierEntry?.allowedAt ? "Dados guardados." : "Pedido enviado. A gente avisa quando liberar." };
}
