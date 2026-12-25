import "server-only";
import { after } from "next/server";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { money } from "./format";
import { buildClass, buildObject, saveUrl, walletClassId, walletEnabled, WalletError, walletObjectId, walletRequest } from "./google-wallet";
import { loyaltyRules, progressText, rewardLabel, rulesText } from "./loyalty";
import { resolveLook, walletLook } from "./loyalty-look";
import { getRewardProduct, loyaltyLookSelect, loyaltyStoreSelect } from "./loyalty-server";
import { ensureStoreGeo } from "./geo";
import { recordError } from "./monitoring";
import { rateLimit } from "./rate-limit";
import { siteUrl } from "./site";
import { stampsUrl, stampsVersion } from "./wallet-stamps";

/* ==========================================================================
   Carteira do Google x banco: cria e atualiza a classe (loja) e os objetos
   (cartões que o cliente salvou). Nada aqui pode travar pedido, selo ou prêmio:
   roda em segundo plano, e erro vira linha no ErrorLog em vez de subir.
   ========================================================================== */

const storeSelect = {
  id: true,
  slug: true,
  status: true,
  deletedAt: true,
  address: true,
  latitude: true,
  longitude: true,
  ...loyaltyLookSelect,
  ...loyaltyStoreSelect,
} satisfies Prisma.StoreSelect;
type StoreRow = Prisma.StoreGetPayload<{ select: typeof storeSelect }>;

const cardSelect = {
  id: true,
  storeId: true,
  stamps: true,
  rewards: true,
  walletGoogleAt: true,
  user: { select: { name: true } },
  store: { select: storeSelect },
} satisfies Prisma.LoyaltyCardSelect;
type CardRow = Prisma.LoyaltyCardGetPayload<{ select: typeof cardSelect }>;

/** no máximo 3 avisos com notificação por cartão a cada 24 h (limite do próprio Google) */
const NOTIFY_LIMIT = 3;
const NOTIFY_WINDOW = 24 * 60 * 60;
/** objetos reenviados ao mesmo tempo quando a loja muda */
const BATCH = 5;
/** cartão com a faixa antiga: a loja toda é reenviada no máximo 1 vez por hora; o cartão de quem viu, a cada 10 min */
const RESYNC_STORE = 60 * 60;
const RESYNC_CARD = 10 * 60;

/** Roda depois da resposta (after); fora de uma requisição (testes, scripts) roda solto */
export function inBackground(task: () => Promise<void>) {
  try {
    after(task);
  } catch {
    void task().catch(() => {});
  }
}

async function report(e: unknown) {
  const message = e instanceof Error ? e.message : String(e);
  await recordError({
    source: "SERVER",
    message: `Google Wallet: ${message}`.slice(0, 1000),
    routePath: "google-wallet",
    routeType: "background",
    stack: e instanceof Error ? e.stack : undefined,
  }).catch(() => {});
}

const absolute = (url: string | null) => (!url ? null : url.startsWith("/") ? `${siteUrl()}${url}` : url);
const live = (s: StoreRow) => !s.deletedAt && s.status !== "DELETED";
const firstName = (name: string | null | undefined) => (name ?? "").trim().split(/\s+/)[0] || "Cliente";

async function storeTexts(s: StoreRow) {
  const rules = loyaltyRules(s);
  const product = rules.rewardType === "PRODUCT" ? await getRewardProduct(s.id, rules.rewardProductId) : null;
  const label = rewardLabel(rules, product, money);
  // prêmio de produto que sumiu: o aviso não cita "prêmio indisponível"
  const named = rules.rewardType !== "PRODUCT" || Boolean(product && product.id === rules.rewardProductId);
  return { rules, label, named, rulesLine: rulesText(rules, label, money) };
}

function walletStore(s: StoreRow, paused: boolean) {
  const look = walletLook(resolveLook(s));
  return {
    id: s.id,
    name: s.name,
    programName: look.title,
    // sem logo da loja, vai o ícone do Vitraa (o Google exige um logo)
    logoUrl: absolute(s.logoUrl) ?? `${siteUrl()}/icons/icon-512.png`,
    color: look.background,
    paused,
    storeUrl: `${siteUrl()}/loja/${s.slug}`,
    // só com o endereço público: quem atende em casa e não o mostra não tem o ponto divulgado
    location: s.latitude != null && s.longitude != null && s.address.trim() ? { lat: s.latitude, lng: s.longitude } : null,
  };
}

/** endereço da faixa de selos como ela é agora (muda junto com selos, regra e visual) */
function heroUrl(c: CardRow, goal: number) {
  const s = c.store;
  const look = walletLook(resolveLook(s));
  return stampsUrl(c.id, stampsVersion({ stamps: c.stamps, rewards: c.rewards, goal, look, logoUrl: s.logoUrl, coverUrl: s.coverUrl }));
}

async function walletObject(c: CardRow, texts: Awaited<ReturnType<typeof storeTexts>>) {
  const s = c.store;
  const goal = texts.rules.goal;
  return buildObject({
    id: c.id,
    storeId: s.id,
    firstName: firstName(c.user.name),
    stamps: c.stamps,
    goal,
    rewards: c.rewards,
    rewardLine: texts.label,
    progressLine: progressText(c, texts.rules, texts.label),
    rulesLine: texts.rulesLine,
    heroUrl: heroUrl(c, goal),
    storeUrl: `${siteUrl()}/loja/${s.slug}`,
    active: live(s),
  });
}

const ok = (status: number) => status >= 200 && status < 300;
function fail(what: string, status: number): never {
  throw new WalletError(`${what} recusado pelo Google (${status}).`);
}

/** Cria a classe da loja ou atualiza a que já existe */
async function putClass(s: StoreRow, paused: boolean) {
  const body = buildClass(walletStore(s, paused));
  const got = await walletRequest("GET", `/loyaltyClass/${walletClassId(s.id)}`);
  const send = (b: Record<string, unknown>) =>
    got.status === 404 ? walletRequest("POST", "/loyaltyClass", b) : walletRequest("PUT", `/loyaltyClass/${walletClassId(s.id)}`, b);
  let res = await send(body);
  if (res.status === 400) {
    // a lista de detalhes é só enfeite: se o Google recusar, o cartão vai sem ela
    await report(new WalletError("Detalhes do cartão recusados pelo Google (400)."));
    const { cardTemplateOverride } = body.classTemplateInfo as Record<string, unknown>;
    res = await send({ ...body, classTemplateInfo: { cardTemplateOverride } });
  }
  if (!ok(res.status)) fail("Classe do cartão", res.status);
}

/** Cria o objeto do cliente ou atualiza o que já existe */
async function putObject(body: Record<string, unknown>) {
  const id = String(body.id);
  const got = await walletRequest("GET", `/loyaltyObject/${id}`);
  const res = got.status === 404 ? await walletRequest("POST", "/loyaltyObject", body) : await walletRequest("PUT", `/loyaltyObject/${id}`, body);
  if (!ok(res.status)) fail("Cartão do cliente", res.status);
}

/**
 * Botão "Adicionar à Carteira do Google": garante a classe e o objeto no Google e
 * devolve o link de salvar. Recusas viram WalletError com mensagem para o cliente.
 */
export async function addCardToGoogleWallet(userId: string, storeId: string): Promise<{ url: string }> {
  if (!walletEnabled()) throw new WalletError("A Carteira do Google ainda não está disponível.");
  const s = await db.store.findFirst({ where: { id: storeId, deletedAt: null, status: { not: "DELETED" } }, select: storeSelect });
  if (!s || !loyaltyRules(s).enabled) throw new WalletError("Esta loja não tem cartão fidelidade ligado.");
  if (s.ownerId === userId) throw new WalletError("O cartão da sua própria loja não vai para a Carteira.");

  const { id } = await db.loyaltyCard.upsert({
    where: { storeId_userId: { storeId, userId } },
    update: {},
    create: { storeId, userId, stamps: 0 },
    select: { id: true },
  });
  const c = await db.loyaltyCard.findUniqueOrThrow({ where: { id }, select: cardSelect });
  try {
    await putClass(s, false);
    await putObject(await walletObject(c, await storeTexts(s)));
  } catch (e) {
    await report(e);
    throw new WalletError("Não deu para falar com a Carteira do Google agora. Tente de novo em instantes.");
  }
  await db.loyaltyCard.update({ where: { id }, data: { walletGoogleAt: new Date() } });
  return { url: await saveUrl([walletObjectId(id)]) };
}

/** Cartão com o desenho antigo. Com limite: muitos clientes abrindo a loja juntos não reenviam tudo várias vezes */
async function refreshOld(storeId: string, cardId: string) {
  if ((await rateLimit(`wallet-resync:${storeId}`, 1, RESYNC_STORE)).ok) await syncWalletStore(storeId);
  else if ((await rateLimit(`wallet-resync-card:${cardId}`, 1, RESYNC_CARD)).ok) await syncWalletCard(cardId);
}

/**
 * O cartão está mesmo na Carteira do cliente? `walletGoogleAt` só diz que ele abriu a página de
 * salvar; quem sabe é o Google (`hasUsers`). A resposta fica guardada em `walletSavedAt`, que vale
 * quando o Google não responde. De quebra, cartão com a faixa antiga é atualizado. Nunca lança.
 */
export async function walletCardSaved(userId: string, storeId: string): Promise<boolean> {
  const c = await db.loyaltyCard.findUnique({ where: { storeId_userId: { storeId, userId } }, select: { ...cardSelect, walletSavedAt: true } });
  if (!c?.walletGoogleAt) return false;
  const before = Boolean(c.walletSavedAt);
  try {
    if (!walletEnabled()) return before;
    const res = await walletRequest("GET", `/loyaltyObject/${walletObjectId(c.id)}`);
    if (!ok(res.status) && res.status !== 404) fail("Consulta do cartão", res.status);
    const object = res.json as { hasUsers?: boolean; heroImage?: { sourceUri?: { uri?: string } } } | null;
    const saved = ok(res.status) && object?.hasUsers === true;
    if (saved !== before) await db.loyaltyCard.update({ where: { id: c.id }, data: { walletSavedAt: saved ? new Date() : null } });
    if (saved && object?.heroImage?.sourceUri?.uri !== heroUrl(c, loyaltyRules(c.store).goal)) inBackground(() => refreshOld(storeId, c.id));
    return saved;
  } catch (e) {
    await report(e);
    return before;
  }
}

/** Texto do aviso; null = não avisa (cartão cheio, parado na meta esperando o cliente usar um prêmio) */
function noticeText(kind: "STAMP" | "REWARD", c: CardRow, goal: number, label: string, named: boolean): string | null {
  if (kind === "REWARD") return named ? `Prêmio liberado: ${label}. Use no próximo pedido.` : "Prêmio liberado! Use no próximo pedido.";
  const left = Math.max(0, goal - c.stamps);
  if (left === 0) return null;
  const prize = named ? `ganhar ${label}` : "o prêmio";
  return left === 1 ? `Novo selo! Falta 1 pedido para ${prize}.` : `Novo selo! Faltam ${left} pedidos para ${prize}.`;
}

/** Atualiza o cartão de um cliente no Google (com aviso, se `notify`). Nunca lança. */
export async function syncWalletCard(cardId: string, notify?: "STAMP" | "REWARD"): Promise<void> {
  try {
    if (!walletEnabled()) return;
    const c = await db.loyaltyCard.findUnique({ where: { id: cardId }, select: cardSelect });
    if (!c?.walletGoogleAt) return;
    const texts = await storeTexts(c.store);
    const body = await walletObject(c, texts);
    const id = walletObjectId(c.id);
    const res = await walletRequest("PATCH", `/loyaltyObject/${id}`, body);
    if (!ok(res.status)) fail("Atualização do cartão", res.status);
    const notice = notify ? noticeText(notify, c, texts.rules.goal, texts.label, texts.named) : null;
    if (!notice || !texts.rules.enabled || !live(c.store)) return;
    if (!(await rateLimit(`wallet-notify:${c.id}`, NOTIFY_LIMIT, NOTIFY_WINDOW)).ok) return;
    const msg = await walletRequest("POST", `/loyaltyObject/${id}/addMessage`, {
      message: {
        id: `${notify!.toLowerCase()}-${Date.now()}`,
        header: c.store.name.slice(0, 60),
        body: notice,
        messageType: "TEXT_AND_NOTIFY",
      },
    });
    if (!ok(msg.status)) fail("Aviso do cartão", msg.status);
  } catch (e) {
    await report(e);
  }
}

export async function syncWalletCardOf(storeId: string, userId: string): Promise<void> {
  try {
    const c = await db.loyaltyCard.findUnique({ where: { storeId_userId: { storeId, userId } }, select: { id: true, walletGoogleAt: true } });
    if (c?.walletGoogleAt) await syncWalletCard(c.id);
  } catch (e) {
    await report(e);
  }
}

/** A loja mudou (regra, visual, nome, logo): atualiza a classe e reenvia os cartões salvos. Nunca lança. */
export async function syncWalletStore(storeId: string): Promise<void> {
  try {
    if (!walletEnabled()) return;
    const cards = await db.loyaltyCard.findMany({ where: { storeId, walletGoogleAt: { not: null } }, select: { id: true } });
    if (!cards.length) return;
    const s = await db.store.findUnique({ where: { id: storeId }, select: storeSelect });
    if (!s) return;
    await putClass(s, !loyaltyRules(s).enabled);
    for (let i = 0; i < cards.length; i += BATCH) await Promise.all(cards.slice(i, i + BATCH).map((c) => syncWalletCard(c.id)));
  } catch (e) {
    await report(e);
  }
}

/** Ponto da loja para o aviso "perto da loja": acha pelo endereço, se ainda não tem, e reenvia a classe. Nunca lança. */
export async function syncWalletPlace(storeId: string): Promise<void> {
  try {
    const s = await db.store.findUnique({
      where: { id: storeId },
      select: { id: true, address: true, neighborhood: true, city: true, state: true, latitude: true, longitude: true, geocodedAt: true },
    });
    if (s) await ensureStoreGeo(s);
  } catch (e) {
    await report(e);
  }
  await syncWalletStore(storeId);
}

/** Loja removida ou conta excluída: os cartões ficam inativos na Carteira. Nunca lança. */
export async function deactivateWalletCards(where: { storeId: string } | { userId: string }): Promise<void> {
  try {
    if (!walletEnabled()) return;
    const cards = await db.loyaltyCard.findMany({ where: { ...where, walletGoogleAt: { not: null } }, select: { id: true } });
    for (let i = 0; i < cards.length; i += BATCH)
      await Promise.all(
        cards.slice(i, i + BATCH).map(async (c) => {
          const res = await walletRequest("PATCH", `/loyaltyObject/${walletObjectId(c.id)}`, { state: "INACTIVE" });
          if (!ok(res.status)) await report(new WalletError(`Desativar cartão recusado pelo Google (${res.status}).`));
        }),
      );
  } catch (e) {
    await report(e);
  }
}
