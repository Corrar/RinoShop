import "server-only";
import type { CourierProfile, CourierStore, Prisma, Store } from "@prisma/client";
import { notFound } from "next/navigation";
import { requireUser, type CurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { documentError } from "@/lib/document";
import { SERVED_CITIES, servedCityByName } from "@/lib/served-cities";
import { getSettings } from "@/lib/settings";
import { worksAtDesk } from "@/lib/staff";
import { activeStaff } from "@/lib/store-team";
import { phoneDigits } from "@/lib/utils";
import { storeUnpaidLock } from "./day";
import { courierView } from "./rules";
import { courierSecretReady } from "./secret";
import type { Fail, FailCode, Mode, Result, Side, Tx } from "./types";

/**
 * Portas da rede de motoboys. São duas famílias:
 * - para CONTRATAR ou aceitar trabalho novo (requireCourierStore, storeCanHire, requireCourier): exigem a rede
 *   ligada, a cidade aberta, a loja liberada e o motoboy em dia;
 * - para cuidar do que JÁ foi fechado (requireDealParty, requireDayParty, requireDayDesk): só conferem de quem é.
 *   Desligar a rede, pausar ou suspender uma loja nunca impede de trabalhar, acertar e pagar.
 * Id de outra pessoa responde "não encontrado", nunca "sem permissão".
 */

/** Recusa com texto para a tela. Na ação do servidor: `catch (e) { return gateFail(e); }` */
export class GateError extends Error {
  constructor(message: string, readonly code: FailCode = "NOT_ALLOWED") {
    super(message);
  }
}
/** Recusa → resposta da ação; outro erro (inclusive redirect e notFound do Next) segue adiante */
export function gateFail(e: unknown): Fail {
  if (e instanceof GateError) return { ok: false, message: e.message, code: e.code };
  throw e;
}

/* ---------- a chave da rede ---------- */

const MODES: readonly string[] = ["OFF", "SIGNUP", "ON"] satisfies Mode[];

/**
 * Como a rede está agora. `mode` já é o que vale: sem o segredo ou sem o WhatsApp do Vitraa (`ready: false`),
 * é OFF, mesmo que o banco diga outra coisa. `client`: dentro de uma transação, lê por ela.
 */
export async function network(client?: Tx): Promise<{ mode: Mode; cities: string[]; signupPaused: boolean; ready: boolean }> {
  const s = client ? await client.settings.findUnique({ where: { id: "global" } }) : await getSettings();
  const ready = courierSecretReady() && phoneDigits(s?.supportPhone) !== "";
  const mode = s && MODES.includes(s.courierNetwork) ? (s.courierNetwork as Mode) : "OFF";
  return {
    mode: ready ? mode : "OFF",
    cities: (s?.courierCities ?? []).filter((slug) => SERVED_CITIES.some((c) => c.slug === slug)),
    signupPaused: s?.courierSignupPaused ?? false,
    ready,
  };
}

function modeProblem(mode: Mode): string | null {
  if (mode === "ON") return null;
  return mode === "SIGNUP" ? "A rede de motoboys ainda está só recebendo cadastros." : "A rede de motoboys está desligada agora.";
}

/** Loja de teste só enxerga motoboy de teste, e o contrário */
export const sameWorld = (storeIsTest: boolean, courierIsTest: boolean): boolean => storeIsTest === courierIsTest;

/* ---------- conta confirmada ---------- */

/** Como a pessoa provou que o e-mail da conta é dela. Google ou Apple ligados com OUTRO e-mail não provam */
export async function confirmedBy(userId: string): Promise<"EMAIL_CODE" | "GOOGLE" | "APPLE" | null> {
  const u = await db.user.findUnique({ where: { id: userId }, select: { email: true, emailConfirmedAt: true, oauthAccounts: { select: { provider: true, email: true } } } });
  if (!u) return null;
  if (u.emailConfirmedAt) return "EMAIL_CODE";
  const proved = new Set(u.oauthAccounts.filter((a) => a.email.trim().toLowerCase() === u.email.trim().toLowerCase()).map((a) => a.provider));
  return proved.has("GOOGLE") ? "GOOGLE" : proved.has("APPLE") ? "APPLE" : null;
}

/* ---------- motoboy ---------- */

/** Conta logada e o cadastro dela, em qualquer situação (telas do próprio motoboy) */
export async function requireCourierUser(next: string): Promise<{ user: CurrentUser; profile: CourierProfile | null }> {
  const user = await requireUser(undefined, next);
  return { user, profile: await db.courierProfile.findUnique({ where: { userId: user.id } }) };
}

/** Pode aceitar trabalho agora: rede ligada, cadastro em dia e CNH válida. Curso e placa que faltam não impedem */
export async function requireCourier(): Promise<{ user: CurrentUser; profile: CourierProfile }> {
  const { user, profile } = await requireCourierUser("/motoboys/meu");
  const off = modeProblem((await network()).mode);
  if (off) throw new GateError(off);
  if (!profile) throw new GateError("Faça seu cadastro de motoboy primeiro.");
  const view = courierView(profile, new Date());
  if (!view.canAccept) throw new GateError(view.text);
  return { user, profile };
}

/* ---------- loja ---------- */

/**
 * A loja pode contratar agora? Usada na entrada das telas e de novo dentro da transação que fecha o contrato
 * (com `client`), porque entre uma coisa e outra ela pode ter sido pausada.
 */
export async function storeCanHire(storeId: string, now: Date, client?: Tx): Promise<Result> {
  const no = (message: string): Fail => ({ ok: false, message, code: "NOT_ALLOWED" });
  const net = await network(client);
  const off = modeProblem(net.mode);
  if (off) return no(off);
  const s = await (client ?? db).store.findUnique({
    where: { id: storeId },
    select: {
      status: true, deletedAt: true, document: true, address: true, whatsapp: true, city: true, state: true,
      owner: { select: { active: true } },
      courierEntry: { select: { allowedAt: true, pausedAt: true, pausedUntil: true } },
    },
  });
  if (!s) return no("Loja não encontrada.");
  if (s.deletedAt || s.status === "DELETED") return no("Esta loja saiu do Vitraa.");
  if (s.status === "SUSPENDED" || !s.owner.active) return no("Esta loja está suspensa no Vitraa.");
  if (s.status !== "ACTIVE") return no("Sua loja ainda não foi liberada no Vitraa.");
  if (!s.document || documentError(s.document)) return no("Falta o CPF ou CNPJ da loja. Preencha em Minha loja.");
  if (!s.address.trim()) return no("Falta o endereço da loja. Preencha em Minha loja.");
  if (!s.whatsapp?.trim()) return no("Falta o WhatsApp da loja. Preencha em Minha loja.");
  const city = servedCityByName(s.city, s.state);
  if (!city || !net.cities.includes(city.slug)) return no(`A rede de motoboys ainda não abriu em ${s.city}.`);
  const e = s.courierEntry;
  if (!e) return no("Peça primeiro a entrada da loja na rede de motoboys.");
  if (!e.allowedAt) return no("Pedido enviado. A gente avisa quando liberar.");
  // pausa com data acaba sozinha nessa hora; sem data, só o dono do Vitraa encerra
  if ((e.pausedAt || e.pausedUntil) && (!e.pausedUntil || e.pausedUntil > now)) return no("Sua loja está pausada na rede de motoboys.");
  const unpaid = await storeUnpaidLock(storeId, now, client);
  return unpaid ? no(unpaid) : { ok: true };
}

/** Dono logado de uma loja que pode contratar agora (a mesma loja que requireMerchant abre no painel) */
export async function requireCourierStore(): Promise<{ user: CurrentUser; store: Store; entry: CourierStore }> {
  const user = await requireUser(undefined, "/painel/motoboys");
  const owned = ["MERCHANT", "ADMIN"].includes(user.role) ? await db.store.findMany({ where: { ownerId: user.id }, orderBy: { createdAt: "asc" }, include: { courierEntry: true } }) : [];
  const found = owned.find((s) => !s.deletedAt) ?? owned[0];
  if (!found) {
    const staff = await db.storeStaff.count({ where: { userId: user.id, ...activeStaff() } });
    throw new GateError(staff ? "Só o dono da loja contrata motoboy." : "Você não tem uma loja no Vitraa.");
  }
  const can = await storeCanHire(found.id, new Date());
  if (!can.ok) throw new GateError(can.message, can.code);
  const { courierEntry, ...store } = found;
  return { user, store, entry: courierEntry! };
}

/* ---------- o que já foi fechado ---------- */

/** O texto cifrado do contrato fica de fora: quem precisa dele busca à parte */
const PARTY = {
  omit: { contractSealed: true },
  include: {
    store: { select: { id: true, ownerId: true, slug: true, name: true, city: true, state: true, isTest: true } },
    profile: { select: { id: true, userId: true, publicName: true, citySlug: true, isTest: true } },
  },
} satisfies Prisma.CourierDealDefaultArgs;
export type PartyDeal = Prisma.CourierDealGetPayload<typeof PARTY>;
export type PartyDay = Prisma.CourierDayGetPayload<{ include: { deal: typeof PARTY } }>;

const goodId = (id: unknown): id is string => typeof id === "string" && id !== "" && id.length <= 40;
const sideOf = (deal: PartyDeal, userId: string): Side | null => (deal.store?.ownerId === userId ? "STORE" : deal.profile?.userId === userId ? "COURIER" : null);

/** Dono da loja ou motoboy deste combinado, com a rede ligada ou não. `next`: para onde voltar depois do login */
export async function requireDealParty(dealId: string, next?: string): Promise<{ user: CurrentUser; side: Side; deal: PartyDeal }> {
  const user = await requireUser(undefined, next);
  const deal = goodId(dealId) ? await db.courierDeal.findUnique({ where: { id: dealId }, ...PARTY }) : null;
  const side = deal && sideOf(deal, user.id);
  if (!deal || !side) notFound();
  return { user, side, deal };
}

const findDay = (dayId: string) => (goodId(dayId) ? db.courierDay.findUnique({ where: { id: dayId }, include: { deal: PARTY } }) : null);

/** O mesmo, para um dia do combinado */
export async function requireDayParty(dayId: string, next?: string): Promise<{ user: CurrentUser; side: Side; day: PartyDay }> {
  const user = await requireUser(undefined, next);
  const day = await findDay(dayId);
  const side = day && sideOf(day.deal, user.id);
  if (!day || !side) notFound();
  return { user, side, day };
}

/** Conferência na porta: dono ou atendente da loja deste dia. O atendente não vê valor, CPF nem contrato */
export async function requireDayDesk(dayId: string, next?: string): Promise<{ user: CurrentUser; day: PartyDay }> {
  const user = await requireUser(undefined, next);
  const day = await findDay(dayId);
  if (!day?.deal.store || !(await worksAtDesk(user.id, day.deal.store.id))) notFound();
  return { user, day };
}
