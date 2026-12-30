import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, Check, Crown, Megaphone, Receipt, Sparkles } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { itemsTitle, storeKindOf } from "@/lib/verticals";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import { canPayCurrentPlan, getStoreLimits } from "@/lib/billing";
import {
  SUBSCRIPTION_STATUS_LABEL,
  TRANSACTION_STATUS_LABEL,
  type SubscriptionStatus,
  type TransactionStatus,
} from "@/lib/constants";
import { date, money } from "@/lib/format";
import { cn, safeJson } from "@/lib/utils";
import { SavedToast } from "@/components/painel/limit-meter";
import { BigHeader, SURFACE } from "@/components/painel/surface";
import { subscribeToPlan } from "./actions";
import { SubscribeButton } from "./subscribe-button";
import { isAndroidApp } from "@/lib/app-mode-server";
import { AppUnavailable } from "@/components/painel/app-unavailable";
import { planPageView } from "@/lib/painel-app-mode";
import { freePlanConfirm } from "@/lib/plan-rules";

export const metadata: Metadata = { title: "Plano" };

const TX_KIND: Record<string, { label: string; icon: typeof Crown }> = {
  AD: { label: "Destaque", icon: Megaphone },
  SUBSCRIPTION: { label: "Assinatura", icon: Crown },
  OTHER: { label: "Outro", icon: Receipt },
};

export default async function PlanoPage({ searchParams }: PageProps<"/painel/plano">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const [settings, plans, transactions, productCount, couponCount, limits] = await Promise.all([
    getSettings(),
    db.plan.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
    db.transaction.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.product.count({ where: { storeId: store.id } }),
    // mesmo critério do limite do plano: ligados e ainda não vencidos
    db.coupon.count({ where: { storeId: store.id, userId: null, active: true, OR: [{ endsAt: null }, { endsAt: { gte: new Date() } }] } }),
    getStoreLimits(store.id),
  ]);
  const inApp = await isAndroidApp();
  const sub = store.subscription;
  const billing = settings.billingEnabled;
  const currentPlanId = sub?.planId ?? settings.defaultPlanId;
  const currentPlan = plans.find((p) => p.id === currentPlanId);
  const subStatus = (sub?.status ?? "FREE") as SubscriptionStatus;
  // app da Play Store: só o plano atual e o uso, sem preços nem convites (ver lib/painel-app-mode.ts)
  const view = planPageView(inApp, billing);
  // no app só dá para voltar ao plano grátis (não é compra): útil quando o teste ou o
  // pagamento do plano pago venceu e a loja saiu do ar
  const freePlan = plans.find((p) => p.priceMonthly <= 0);
  const paidNow = (sub?.plan.priceMonthly ?? currentPlan?.priceMonthly ?? 0) > 0;
  const offerFree = inApp && billing && freePlan && freePlan.id !== currentPlanId && paidNow && subStatus !== "ACTIVE" ? freePlan : null;
  // plano pago em que a loja já está: em teste, vencido ou perto do fim, dá para pagar aqui mesmo
  const now = new Date();
  const payCurrent = billing && canPayCurrentPlan(sub, now);
  const periodRunning = Boolean(sub?.currentPeriodEnd && sub.currentPeriodEnd > now && (subStatus === "TRIAL" || subStatus === "ACTIVE"));
  const statusTone = !billing || subStatus === "ACTIVE" || subStatus === "FREE" ? "ok" : subStatus === "TRIAL" ? "wait" : "bad";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-8">
      <BigHeader
        eyebrow="Acompanhar"
        title="Seu plano"
        description={view.description}
      />
      {sp.pago === "1" && <SavedToast message="Pagamento confirmado! Seu plano já está ativo." />}

      {inApp && <AppUnavailable what="seu plano e seus limites" />}
      {offerFree && (
        <section className={cn(SURFACE, "grid gap-4 p-5 sm:flex sm:items-center sm:p-7")}>
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold leading-tight tracking-[-0.01em] text-ink">Continuar no plano {offerFree.name}</h2>
            <p className="mt-1 text-[14px] leading-snug text-fg-2">Sua loja volta a aparecer para os clientes, com os limites desse plano.</p>
          </div>
          <div className="sm:w-[260px]">
            <SubscribeButton action={subscribeToPlan.bind(null, offerFree.id)} confirm={freePlanConfirm(sub, now)}>
              Mudar para o plano {offerFree.name}
            </SubscribeButton>
          </div>
        </section>
      )}
      {view.launchCard && <LaunchCard />}

      {/* plano atual + uso */}
      <section className={cn(SURFACE, "grid grid-cols-[minmax(0,1fr)] gap-6 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:gap-10")}>
        <div className="flex min-w-0 items-start gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink">
            <Crown className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-fg-3">Plano atual</p>
            <p className="mt-0.5 text-[26px] font-bold leading-tight tracking-[-0.03em] text-ink">
              {sub?.plan.name ?? currentPlan?.name ?? "Grátis"}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <StatusPill tone={statusTone} label={billing ? SUBSCRIPTION_STATUS_LABEL[subStatus] : inApp ? "Ativo" : "Grátis no lançamento"} />
              {billing && sub?.currentPeriodEnd && (
                <span className="text-[13px] text-fg-2">
                  {subStatus === "TRIAL" ? "Teste até" : subStatus === "ACTIVE" && periodRunning ? "Renova em" : "Venceu em"}{" "}
                  <b className="font-semibold text-ink">{date(sub.currentPeriodEnd)}</b>
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="grid min-w-0 grid-cols-2 gap-5 lg:gap-6">
          <Usage label={itemsTitle(storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }))} used={productCount} max={limits.maxProducts} enforced={limits.enforced} href="/painel/produtos" inApp={inApp} />
          <Usage label="Cupons ativos" used={couponCount} max={limits.maxCoupons} enforced={limits.enforced} href="/painel/cupons" inApp={inApp} />
        </div>
      </section>

      {/* planos */}
      {view.plans && <section className="grid gap-3">
        <div className="px-1">
          <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-ink">Planos</h2>
          <p className="mt-0.5 text-[14px] text-fg-2">
            {billing ? "Mude quando quiser. O pagamento é por PIX, mês a mês." : "Os preços valem só depois do lançamento — até lá, tudo é grátis."}
          </p>
        </div>
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 md:grid-cols-3 md:gap-4">
          {plans.map((plan) => {
            const features = safeJson<string[]>(plan.features, []);
            const current = plan.id === currentPlanId;
            const dark = plan.highlighted;
            return (
              <li
                key={plan.id}
                className={cn(
                  "relative isolate flex flex-col overflow-hidden rounded-[28px] p-6 sm:p-7",
                  dark ? "theme-ink bg-ink text-on-ink shadow-[0_18px_36px_-20px_rgb(0_0_0/.55)]" : "bg-card shadow-float",
                )}
              >
                {dark && (
                  <span
                    aria-hidden
                    className="pointer-events-none absolute -right-24 -top-28 -z-10 size-80 rounded-full bg-[radial-gradient(closest-side,rgb(233_69_47/.38),transparent)]"
                  />
                )}
                <div className="flex items-center justify-between gap-2">
                  <p className={cn("text-[15px] font-semibold", dark ? "text-[#ff8a70]" : "text-ink")}>{plan.name}</p>
                  <span className="flex gap-1.5">
                    {dark && !current && (
                      <span className="inline-flex h-6 items-center rounded-full border-[1.5px] border-white/30 px-2.5 text-[11.5px] font-semibold">
                        Mais escolhido
                      </span>
                    )}
                    {current && (
                      <span
                        className={cn(
                          "inline-flex h-6 items-center gap-1.5 rounded-full border-[1.5px] px-2.5 text-[11.5px] font-semibold",
                          dark ? "border-white text-white" : "border-ink text-ink",
                        )}
                      >
                        <span className="size-1.5 rounded-full bg-mint" aria-hidden />
                        Atual
                      </span>
                    )}
                  </span>
                </div>
                <p className="mt-4 flex items-baseline gap-1">
                  <span className="text-[40px] font-bold leading-none tracking-[-0.04em] tabular-nums">
                    {plan.priceMonthly ? money(plan.priceMonthly).replace(",00", "") : "R$ 0"}
                  </span>
                  <span className={cn("text-[14px]", dark ? "text-white/55" : "text-fg-2")}>/mês</span>
                </p>
                {plan.description && (
                  <p className={cn("mt-2 text-[14px] leading-snug", dark ? "text-white/65" : "text-fg-2")}>{plan.description}</p>
                )}
                <ul className={cn("mt-5 grid gap-3 border-t pt-5 text-[14px]", dark ? "border-white/12" : "border-line")}>
                  {features.map((f) => (
                    <li key={f} className="flex items-start gap-2.5">
                      <span
                        className={cn(
                          "mt-px grid size-[18px] shrink-0 place-items-center rounded-full border-[1.5px]",
                          dark ? "border-white/70" : "border-ink",
                        )}
                      >
                        <Check className="size-2.5" strokeWidth={3.5} />
                      </span>
                      <span className={dark ? "text-white/90" : "text-fg"}>{f}</span>
                    </li>
                  ))}
                </ul>
                <div className="mt-auto pt-6">
                  {current && payCurrent && plan.priceMonthly > 0 ? (
                    <>
                      <SubscribeButton action={subscribeToPlan.bind(null, plan.id)} onDark={dark}>
                        {subStatus === "ACTIVE" ? "Renovar" : "Assinar"} por {money(plan.priceMonthly)}/mês
                      </SubscribeButton>
                      {periodRunning && (
                        <p className={cn("mt-2.5 text-center text-[12.5px] leading-snug", dark ? "text-white/65" : "text-fg-2")}>
                          Pode pagar já: os 30 dias só começam quando {subStatus === "TRIAL" ? "o teste" : "o período atual"} acabar.
                        </p>
                      )}
                    </>
                  ) : current ? (
                    <span
                      className={cn(
                        "inline-flex h-12 w-full items-center justify-center rounded-full text-[14px] font-semibold",
                        dark ? "bg-white/10 text-white" : "bg-sunken text-fg-2",
                      )}
                    >
                      {billing ? "Seu plano atual" : "Incluído no lançamento"}
                    </span>
                  ) : !billing ? (
                    <span
                      title="Durante o lançamento não há cobrança"
                      className={cn(
                        "inline-flex h-12 w-full items-center justify-center rounded-full border-[1.5px] border-dashed text-[13.5px] font-medium",
                        dark ? "border-white/25 text-white/70" : "border-line-2 text-fg-2",
                      )}
                    >
                      Disponível após o lançamento
                    </span>
                  ) : (
                    <SubscribeButton
                      action={subscribeToPlan.bind(null, plan.id)}
                      onDark={dark}
                      confirm={plan.priceMonthly > 0 ? null : freePlanConfirm(sub, now)}
                    >
                      {plan.priceMonthly > 0 ? `Assinar por ${money(plan.priceMonthly)}/mês` : "Mudar para o grátis"}
                    </SubscribeButton>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>}

      {/* pagamentos */}
      {view.payments && <section className={cn(SURFACE, "p-5 sm:p-7")}>
        <h2 className="text-[18px] font-semibold leading-tight tracking-[-0.01em] text-ink">Pagamentos</h2>
        <p className="mt-1 text-[13.5px] text-fg-2">Destaques e assinaturas pagos pela sua loja.</p>
        {transactions.length === 0 ? (
          <div className="mt-5 flex flex-col items-center rounded-[22px] bg-sunken/70 px-6 py-10 text-center">
            <span className="grid size-12 place-items-center rounded-full border-[1.5px] border-ink text-ink">
              <Receipt className="size-5" />
            </span>
            <p className="mt-3 text-[16px] font-semibold text-ink">Nenhum pagamento ainda</p>
            <p className="mt-1 max-w-xs text-[13.5px] leading-snug text-fg-2">
              Quando você comprar um destaque ou assinar um plano, ele aparece aqui.
            </p>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {transactions.map((t) => {
              const kind = TX_KIND[t.type] ?? TX_KIND.OTHER;
              const Icon = kind.icon ?? Sparkles;
              const status = t.status as TransactionStatus;
              return (
                <li key={t.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:gap-x-4">
                  <span className="hidden size-10 place-items-center rounded-full border-[1.5px] border-ink text-ink sm:grid">
                    <Icon className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-[14.5px] font-semibold leading-snug text-ink sm:truncate">{t.description.replace(/ \([a-z0-9-]+\)$/, "")}</p>
                    <p className="mt-0.5 truncate text-[12.5px] text-fg-2">
                      {kind.label} · {date(t.paidAt ?? t.createdAt)}
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1 sm:flex-row-reverse sm:items-center sm:gap-3">
                    <b className="whitespace-nowrap text-[15px] font-semibold tracking-[-0.01em] text-ink tabular-nums">{money(t.amount)}</b>
                    <TxPill status={status} />
                  </div>
                  {status === "PENDING" ? (
                    <Link
                      href={`/painel/pagamento/${t.id}`}
                      className="col-span-2 inline-flex h-10 items-center justify-center gap-1 rounded-full bg-ink px-4 sm:col-span-1 sm:w-[96px] text-[13.5px] font-semibold text-on-ink transition-transform active:scale-[.98]"
                    >
                      Pagar <ArrowUpRight className="size-4" />
                    </Link>
                  ) : (
                    <span className="hidden sm:block sm:w-[96px]" aria-hidden />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>}
    </div>
  );
}

function LaunchCard() {
  return (
    <section className="relative isolate overflow-hidden rounded-[28px] theme-ink bg-ink px-5 py-6 text-on-ink shadow-[0_18px_36px_-20px_rgb(0_0_0/.55)] sm:p-8">
      <span
        aria-hidden
        className="pointer-events-none absolute -right-20 -top-24 -z-10 size-80 rounded-full bg-[radial-gradient(closest-side,rgb(233_69_47/.42),transparent)]"
      />
      <p className="text-[13px] font-semibold text-[#ff8a70]">Lançamento</p>
      <h2 className="mt-1 text-[26px] font-semibold leading-[1.1] tracking-[-0.02em] sm:text-[32px]">Grátis enquanto a Região conhece o Vitraa</h2>
      <p className="mt-2 max-w-xl text-[15px] leading-relaxed text-white/65">
        Todos os recursos liberados, sem limite de produtos ou cupons. Você será avisado com antecedência antes de qualquer
        cobrança.
      </p>
      <ul className="mt-5 flex flex-wrap gap-2">
        {["Sem cartão", "Sem limite", "Aviso antes de cobrar"].map((t) => (
          <li key={t} className="inline-flex h-8 items-center gap-1.5 rounded-full border-[1.5px] border-white/25 px-3 text-[12.5px] font-semibold">
            <Check className="size-3.5" strokeWidth={3} />
            {t}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Usage({
  label,
  used,
  max,
  enforced,
  href,
  inApp = false,
}: {
  label: string;
  used: number;
  max: number | null;
  enforced: boolean;
  href: string;
  /** app da Play Store: sem "no lançamento" (não anuncia cobrança futura) */
  inApp?: boolean;
}) {
  const limited = enforced && max != null;
  const pct = limited ? Math.min(100, max > 0 ? (used / max) * 100 : 100) : 0;
  const near = limited && pct >= 90;
  return (
    <Link href={href} className="group block min-w-0">
      <span className="flex items-baseline justify-between gap-2">
        <span className="truncate text-[13px] font-medium text-fg-2">{label}</span>
        <ArrowUpRight className="size-4 shrink-0 text-fg-3 transition-colors group-hover:text-ink" />
      </span>
      <span className="mt-1.5 flex items-baseline gap-1.5">
        <b className="text-[28px] font-bold leading-none tracking-[-0.03em] text-ink tabular-nums">{used}</b>
        <span className="text-[14px] text-fg-3">{limited ? `de ${max}` : ""}</span>
      </span>
      <span className="mt-3 block h-2 overflow-hidden rounded-full bg-sunken">
        {limited ? (
          <span className={cn("block h-full rounded-full", near ? "bg-coral" : "bg-ink")} style={{ width: `${Math.max(pct, used ? 4 : 0)}%` }} />
        ) : (
          <span className="block h-full w-full rounded-full bg-[repeating-linear-gradient(90deg,var(--color-ink)_0_6px,transparent_6px_10px)] opacity-15" />
        )}
      </span>
      <span className={cn("mt-2 block truncate text-[12px]", near ? "font-semibold text-coral" : "text-fg-3")}>
        {!limited ? (enforced ? "Ilimitado no seu plano" : <>Sem limite{!inApp && <span className="max-sm:hidden"> no lançamento</span>}</>) : used >= (max ?? 0) ? "Limite atingido" : near ? "Quase no limite" : `${max - used} livres no plano`}
      </span>
    </Link>
  );
}

function StatusPill({ tone, label }: { tone: "ok" | "wait" | "bad"; label: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-2.5 text-[11.5px] font-semibold",
        tone === "bad" ? "border-coral text-coral" : "border-ink text-ink",
      )}
    >
      <span className={cn("size-1.5 rounded-full", tone === "ok" ? "bg-mint" : tone === "wait" ? "bg-amber" : "bg-coral")} aria-hidden />
      {label}
    </span>
  );
}

function TxPill({ status }: { status: TransactionStatus }) {
  const muted = status === "CANCELLED" || status === "REFUNDED";
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border-[1.5px] px-2.5 text-[11.5px] font-semibold",
        status === "FAILED" ? "border-coral text-coral" : muted ? "border-line-2 text-fg-3" : "border-ink text-ink",
      )}
    >
      {status === "PENDING" && <span className="size-1.5 rounded-full bg-amber" aria-hidden />}
      {status === "PAID" && <span className="size-1.5 rounded-full bg-mint" aria-hidden />}
      {TRANSACTION_STATUS_LABEL[status] ?? status}
    </span>
  );
}
