import "server-only";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { slugify } from "@/lib/utils";

const DAY = 86_400_000;

/** Endereços que já são páginas em /equipe/<...>: uma loja com esse nome vira "entrar-2" */
const RESERVED_SLUGS = ["entrar", "responder"];

/** Gera um slug único: nome-da-loja, nome-da-loja-2, ... */
export async function uniqueSlug(name: string) {
  const base = slugify(name).replace(/-+$/, "") || "loja";
  for (let i = 1; i <= 30; i++) {
    const candidate = i === 1 ? base : `${base}-${i}`;
    if (RESERVED_SLUGS.includes(candidate)) continue;
    const taken = await db.store.findUnique({ where: { slug: candidate }, select: { id: true } });
    if (!taken) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

/** Plano padrão (configuração) ou o mais barato ativo */
export async function defaultPlan() {
  const settings = await getSettings();
  return (
    (settings.defaultPlanId && (await db.plan.findUnique({ where: { id: settings.defaultPlanId } }))) ||
    (await db.plan.findFirst({ where: { active: true }, orderBy: [{ priceMonthly: "asc" }, { sortOrder: "asc" }] }))
  );
}

/** Dados da assinatura inicial de uma loja nova (teste grátis se a cobrança estiver ligada) */
export function initialSubscription(
  planId: string,
  settings: { billingEnabled: boolean; trialDays: number },
) {
  return settings.billingEnabled
    ? { planId, status: "TRIAL", currentPeriodEnd: new Date(Date.now() + settings.trialDays * DAY) }
    : { planId, status: "FREE" };
}

/** A conta é dona de uma loja não excluída? (usado para o atalho "Minha loja" do admin) */
export async function ownsActiveStore(userId: string) {
  const store = await db.store.findFirst({ where: { ownerId: userId, deletedAt: null }, select: { id: true } });
  return Boolean(store);
}
