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
        eyebrow="Crescer"
        title="Seu plano"
        description="Escolha o plano que combina com o tamanho da sua loja. Sem fidelidade: cancele quando quiser."
      />
      {sp.pago === "1" && <SavedToast message="Pagamento confirmado! Seu plano já está ativo." />}

      {!billing && (
        <section className="relative overflow-hidden rounded-[28px] bg-mint p-6 text-white shadow-vivid sm:p-8">
          <div
            className="pointer-events-none absolute inset-0 opacity-25"
            style={{
              backgroundImage: "radial-gradient(rgb(255 255 255 / .7) 1px, transparent 1.5px)",
              backgroundSize: "18px 18px",
              maskImage: "linear-gradient(110deg, transparent 35%, #000)",
            }}
          />
          <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
            <span className="grid size-12 shrink-0 place-items-center rounded-full bg-white/25">
              <PartyPopper className="size-6" />
            </span>
            <div>
              <h2 className="font-display text-[24px] font-bold leading-tight tracking-[-0.03em] sm:text-[28px]">
                Grátis durante o lançamento
              </h2>
              <p className="mt-1 max-w-2xl text-[14.5px] leading-relaxed text-white/90">
                Durante o lançamento o RinoShop é 100% gratuito — você será avisado antes de qualquer cobrança. Aproveite
                todos os recursos sem limite de produtos ou cupons.
              </p>
            </div>
          </div>
        </section>
      )}

      <Card>
        <CardBody className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-2xl bg-amber text-ink">
              <Crown className="size-5" />
            </span>
            <div>
              <p className="eyebrow !text-[10.5px]">Plano atual</p>
              <p className="font-display text-xl font-semibold tracking-tight">
                {sub?.plan.name ?? "Grátis"}{" "}
                <Badge tone={subStatus === "ACTIVE" || subStatus === "FREE" ? "mint" : subStatus === "TRIAL" ? "sky" : "danger"}>
                  {billing ? SUBSCRIPTION_STATUS_LABEL[subStatus] : "Grátis no lançamento"}
                </Badge>
              </p>
            </div>
          </div>
          <div className="text-[13px] text-fg-3 sm:text-right">
            {billing && sub?.currentPeriodEnd ? (
              <p>
                {subStatus === "TRIAL" ? "Teste grátis até" : subStatus === "ACTIVE" ? "Renova em" : "Vencimento"}{" "}
                <b className="text-fg-2">{date(sub.currentPeriodEnd)}</b>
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
                "relative flex flex-col gap-5 rounded-[28px] p-6",
                hl ? "bg-lavender text-ink shadow-vivid md:-translate-y-2" : "border-[.5px] border-line-2 bg-card shadow-mat",
              )}
            >
              {hl && (
                <span className="absolute right-5 top-5 rounded-full bg-ink px-2.5 py-1 text-[11px] font-semibold text-white">
                  Mais escolhido
                </span>
              )}
              <div>
                <p className={cn("eyebrow", hl && "!text-ink/70")}>{plan.name}</p>
                <p className="mt-3 flex items-baseline gap-1">
                  <span className="font-display text-[40px] font-bold leading-none tracking-[-0.045em]">
                    {plan.priceMonthly ? money(plan.priceMonthly).replace(",00", "") : "R$ 0"}
                  </span>
                  <span className={cn("text-[13px]", hl ? "text-ink/60" : "text-fg-3")}>/mês</span>
                </p>
                <p className={cn("mt-2 text-[13.5px]", hl ? "text-ink/75" : "text-fg-3")}>{plan.description}</p>
              </div>
              <ul className="grid gap-2 text-[13.5px]">
                {features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className={cn("mt-0.5 size-4 shrink-0", hl ? "text-ink" : "text-mint")} />
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-auto">
                {current ? (
                  <span
                    className={cn(
                      "inline-flex h-12 w-full items-center justify-center rounded-full text-[14px] font-semibold",
                      hl ? "bg-ink/10" : "bg-sunken text-fg-2",
                    )}
                  >
                    {billing ? "Seu plano atual" : "Incluído no lançamento"}
                  </span>
                ) : !billing ? (
                  <span
                    className={cn(
                      "inline-flex h-12 w-full items-center justify-center rounded-full text-[13px] font-medium",
                      hl ? "bg-ink/10 text-ink/70" : "bg-sunken text-fg-3",
                    )}
                    title="Durante o lançamento não há cobrança"
                  >
                    Disponível após o lançamento
                  </span>
                ) : (
                  <ActionButton
                    action={subscribeToPlan.bind(null, plan.id)}
                    variant={hl ? "primary" : "secondary"}
                    size="lg"
                    className={cn("w-full", hl && "bg-ink text-white hover:bg-black")}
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
                    <td className="max-w-[280px] truncate">{t.description.replace(/ \([a-z0-9-]+\)$/, "")}</td>
                    <td className="text-fg-3">{TRANSACTION_TYPE_LABEL[t.type as TransactionType] ?? t.type}</td>
                    <td>
                      <Badge tone={TX_TONE[t.status as TransactionStatus] ?? "neutral"}>
                        {TRANSACTION_STATUS_LABEL[t.status as TransactionStatus] ?? t.status}
                      </Badge>
                    </td>
                    <td className="whitespace-nowrap text-right font-semibold">{money(t.amount)}</td>
                    <td className="text-right">
                      {t.status === "PENDING" && (
                        <ButtonLink href={`/painel/pagamento/${t.id}`} size="sm" variant="secondary">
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
