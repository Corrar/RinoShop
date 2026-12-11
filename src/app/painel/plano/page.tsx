import type { Metadata } from "next";
import { Check, Crown, PartyPopper, Receipt } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/settings";
import {
  SUBSCRIPTION_STATUS_LABEL,
  TRANSACTION_STATUS_LABEL,
  TRANSACTION_TYPE_LABEL,
  type SubscriptionStatus,
  type TransactionStatus,
  type TransactionType,
} from "@/lib/constants";
import { date, money } from "@/lib/format";
import { cn, safeJson } from "@/lib/utils";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState, PageHeader, Table } from "@/components/ui/misc";
import { ActionButton } from "@/components/painel/confirm-button";
import { SavedToast } from "@/components/painel/limit-meter";
import { subscribeToPlan } from "./actions";

export const metadata: Metadata = { title: "Plano" };

const TX_TONE: Record<TransactionStatus, BadgeTone> = {
  PENDING: "amber",
  PAID: "mint",
  REFUNDED: "lavender",
  FAILED: "danger",
  CANCELLED: "neutral",
};

export default async function PlanoPage({ searchParams }: PageProps<"/painel/plano">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const [settings, plans, transactions, productCount, couponCount] = await Promise.all([
    getSettings(),
    db.plan.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
    db.transaction.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    db.product.count({ where: { storeId: store.id } }),
    db.coupon.count({ where: { storeId: store.id, active: true } }),
  ]);
  const sub = store.subscription;
  const billing = settings.billingEnabled;
  const currentPlanId = sub?.planId ?? settings.defaultPlanId;
  const subStatus = (sub?.status ?? "FREE") as SubscriptionStatus;

  return (
    <div className="grid gap-8">
      <PageHeader
        eyebrow="Crescer" emoji="💎"
        title="Seu plano"
        description="Escolha o plano que combina com o tamanho da sua loja. Sem fidelidade: cancele quando quiser."
      />
      {sp.pago === "1" && <SavedToast message="Pagamento confirmado! Seu plano já está ativo." />}

      {!billing && (
        <section className="relative overflow-hidden rounded-2xl border border-mint/30 bg-mint-soft p-5 sm:p-6">
          <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-mint text-white">
              <PartyPopper className="size-6" />
            </span>
            <div>
              <h2 className="text-[20px] font-bold leading-tight tracking-[-0.02em] text-[#2e7d4f] sm:text-[22px]">
                Grátis durante o lançamento
              </h2>
              <p className="mt-1 max-w-2xl text-[14px] leading-relaxed text-fg">
                Durante o lançamento o PedeRino é 100% gratuito — você será avisado antes de qualquer cobrança. Aproveite
                todos os recursos sem limite de produtos ou cupons.
              </p>
            </div>
          </div>
        </section>
      )}

      <Card>
        <CardBody className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-full bg-coral-soft text-coral">
              <Crown className="size-5" />
            </span>
            <div>
              <p className="eyebrow">Plano atual</p>
              <p className="flex flex-wrap items-center gap-2 text-xl font-bold tracking-tight text-ink">
                {sub?.plan.name ?? "Grátis"}{" "}
                <Badge tone={subStatus === "ACTIVE" || subStatus === "FREE" ? "mint" : subStatus === "TRIAL" ? "sky" : "danger"}>
                  {billing ? SUBSCRIPTION_STATUS_LABEL[subStatus] : "Grátis no lançamento"}
                </Badge>
              </p>
            </div>
          </div>
          <div className="text-[13px] text-fg-2 sm:text-right">
            {billing && sub?.currentPeriodEnd ? (
              <p>
                {subStatus === "TRIAL" ? "Teste grátis até" : subStatus === "ACTIVE" ? "Renova em" : "Vencimento"}{" "}
                <b className="text-ink">{date(sub.currentPeriodEnd)}</b>
              </p>
            ) : null}
            <p>
              {productCount} produtos · {couponCount} cupons ativos
            </p>
          </div>
        </CardBody>
      </Card>

      <section className="grid gap-4 md:grid-cols-3">
        {plans.map((plan) => {
          const features = safeJson<string[]>(plan.features, []);
          const current = plan.id === currentPlanId;
          const hl = plan.highlighted;
          return (
            <article
              key={plan.id}
              className={cn(
                "relative flex flex-col gap-5 rounded-2xl bg-white p-6",
                hl ? "border-2 border-coral shadow-mat md:-translate-y-2" : "border border-line",
              )}
            >
              {hl && (
                <span className="absolute -top-3 left-6 rounded-full bg-coral px-3 py-1 text-[11.5px] font-bold text-white">
                  Mais escolhido
                </span>
              )}
              {current && (
                <span className="absolute right-5 top-5 rounded-full bg-mint-soft px-2.5 py-0.5 text-[11.5px] font-semibold text-[#2e7d4f]">
                  Atual
                </span>
              )}
              <div>
                <p className={cn("text-[15px] font-semibold", hl ? "text-coral" : "text-ink")}>{plan.name}</p>
                <p className="mt-3 flex items-baseline gap-1">
                  <span className="text-[38px] font-extrabold leading-none tracking-[-0.02em] text-ink">
                    {plan.priceMonthly ? money(plan.priceMonthly).replace(",00", "") : "R$ 0"}
                  </span>
                  <span className="text-[13px] text-fg-2">/mês</span>
                </p>
                <p className="mt-2 text-[13.5px] text-fg-2">{plan.description}</p>
              </div>
              <ul className="grid gap-2.5 border-t border-line pt-4 text-[13.5px] text-fg">
                {features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-mint" />
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-auto">
                {current ? (
                  <span
                    className={cn(
                      "inline-flex h-12 w-full items-center justify-center rounded-[10px] text-[14px] font-semibold",
                      hl ? "bg-coral-soft text-coral" : "bg-sunken text-fg",
                    )}
                  >
                    {billing ? "Seu plano atual" : "Incluído no lançamento"}
                  </span>
                ) : !billing ? (
                  <span
                    className={cn(
                      "inline-flex h-12 w-full items-center justify-center rounded-[10px] border border-dashed text-[13px] font-medium",
                      hl ? "border-coral/40 text-coral" : "border-line-2 text-fg-2",
                    )}
                    title="Durante o lançamento não há cobrança"
                  >
                    Disponível após o lançamento
                  </span>
                ) : (
                  <ActionButton
                    action={subscribeToPlan.bind(null, plan.id)}
                    variant={hl ? "primary" : "outline"}
                    size="lg"
                    className="w-full"
                  >
                    {plan.priceMonthly > 0 ? `Assinar por ${money(plan.priceMonthly)}/mês` : "Mudar para o grátis"}
                  </ActionButton>
                )}
              </div>
            </article>
          );
        })}
      </section>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Histórico de pagamentos</CardTitle>
            <p className="mt-1 text-[13px] text-fg-3">Destaques e assinaturas pagos pela sua loja.</p>
          </div>
        </CardHeader>
        <CardBody className="px-0 sm:px-2">
          {transactions.length === 0 ? (
            <div className="px-5">
              <EmptyState icon={<Receipt />} title="Nenhum pagamento ainda" description="Quando você comprar um destaque ou assinar um plano, ele aparece aqui." />
            </div>
          ) : (
            <Table>
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Descrição</th>
                  <th>Tipo</th>
                  <th>Status</th>
                  <th className="text-right">Valor</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {transactions.map((t) => (
                  <tr key={t.id}>
                    <td className="whitespace-nowrap text-fg-2">{date(t.paidAt ?? t.createdAt)}</td>
                    <td className="max-w-[280px] truncate text-ink">{t.description.replace(/ \([a-z0-9-]+\)$/, "")}</td>
                    <td className="text-fg-2">{TRANSACTION_TYPE_LABEL[t.type as TransactionType] ?? t.type}</td>
                    <td>
                      <Badge tone={TX_TONE[t.status as TransactionStatus] ?? "neutral"}>
                        {TRANSACTION_STATUS_LABEL[t.status as TransactionStatus] ?? t.status}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap text-right font-semibold text-ink tabular-nums">{money(t.amount)}</td>
                    <td className="text-right">
                      {t.status === "PENDING" && (
                        <ButtonLink href={`/painel/pagamento/${t.id}`} size="sm" variant="primary">
                          Pagar
                        </ButtonLink>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
