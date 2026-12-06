import type { Metadata } from "next";
import { Calculator, Check, EyeOff, Lock, Pencil, Power, ShieldCheck, Sparkles } from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle, Sunken } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Field, Input, Select, Switch } from "@/components/ui/field";
import { Segmented } from "@/components/ui/segmented";
import { ActionButton, ActionForm, ConfirmSubmit } from "@/components/admin/action-form";
import { PlanForm } from "@/components/admin/plan-form";
import { SectionTitle, sp } from "@/components/admin/bits";
import { billingProjection, getPlansBoard } from "@/lib/queries/admin";
import { SUBSCRIPTION_STATUS_LABEL, VIVID, type SubscriptionStatus } from "@/lib/constants";
import { money, number } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deletePlan, saveBillingSettings, savePlan, setBillingEnabled } from "./actions";

export const metadata: Metadata = { title: "Planos" };

export default async function PlansPage({ searchParams }: PageProps<"/admin/planos">) {
  const params = await searchParams;
  const b = await getPlansBoard();
  const { settings } = b;
  const editing = b.plans.find((p) => p.id === sp(params.edit)) ?? null;
  const paidPlans = b.plans.filter((p) => p.priceMonthly > 0);
  const simPlan = paidPlans.find((p) => p.id === sp(params.sim)) ?? paidPlans.find((p) => p.highlighted) ?? paidPlans[0];
  const on = settings.billingEnabled;

  return (
    <div className="grid grid-cols-1 gap-8">
      <PageHeader
        eyebrow="Monetização"
        title="Planos e assinaturas"
        description="No lançamento, todas as lojas usam o RinoShop de graça. Quando a cidade estiver usando, ligue a cobrança e as lojas passam a assinar um plano."
      />

      {/* Grande switch da cobrança */}
      <section
        className={cn(
          "relative overflow-hidden rounded-[28px] p-6 sm:p-8",
          on ? "shadow-vivid" : "border-[.5px] border-line-2 bg-card shadow-mat",
        )}
        style={on ? { background: VIVID.lavender, color: "#0B0B0B" } : undefined}
      >
        {!on && <div className="pointer-events-none absolute -right-20 -top-28 size-80 rounded-full bg-lavender/15 blur-3xl" />}
        <div className="relative grid gap-6 lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className={cn("grid size-7 place-items-center rounded-full [&_svg]:size-3.5", on ? "bg-white/45" : "bg-sunken text-lavender")}>
                <Power />
              </span>
              <span className={cn("eyebrow !text-[11px]", on && "!text-current opacity-75")}>Cobrança de assinaturas</span>
            </div>
            <h2 className="mt-4 font-display text-[34px] font-bold leading-none tracking-[-0.045em] sm:text-[44px]">
              {on ? "Ligada" : "Desligada"}
            </h2>
            <p className={cn("mt-3 max-w-2xl text-[14px] leading-relaxed", on ? "opacity-75" : "text-fg-3")}>
              {on
                ? "Os limites dos planos estão valendo e só aparecem no app as lojas com assinatura Grátis, em teste dentro do prazo ou ativa."
                : "Todas as lojas ativas aparecem no app, sem limite de produtos ou cupons. Nenhuma cobrança é feita."}
            </p>
          </div>
          <div className="flex items-center gap-4 lg:flex-col lg:items-end">
            <span
              aria-hidden
              className={cn(
                "relative inline-flex h-11 w-[76px] shrink-0 rounded-full p-1 transition-colors",
                on ? "bg-ink" : "bg-sunken shadow-hi ring-[.5px] ring-line-2",
              )}
            >
              <span
                className={cn(
                  "block size-9 rounded-full transition-transform duration-300 ease-spring",
                  on ? "translate-x-8 bg-lavender" : "bg-fg-3",
                )}
              />
            </span>
            <ActionButton
              action={setBillingEnabled}
              fields={{ enabled: on ? "false" : "true" }}
              variant={on ? "primary" : "coral"}
              confirmVariant={on ? "primary" : "coral"}
              size="md"
              confirm={on ? "Desligar e liberar todas as lojas?" : `Ligar agora? ${b.wouldHide} loja(s) sairiam do app.`}
              confirmLabel={on ? "Desligar" : "Ligar cobrança"}
            >
              {on ? "Desligar cobrança" : "Ligar cobrança"}
            </ActionButton>
          </div>
        </div>
        <div className={cn("relative mt-6 grid gap-3 border-t pt-5 text-[13px] sm:grid-cols-3", on ? "border-black/10" : "border-line")}>
          <Impact on={on} icon={<EyeOff />} title={`${b.wouldHide} loja(s) somem do app`} text="Assinaturas com pagamento pendente, canceladas ou com teste vencido deixam de aparecer." />
          <Impact on={on} icon={<Lock />} title="Limites passam a valer" text="Máximo de produtos e cupons de cada plano é aplicado no painel do lojista." />
          <Impact on={on} icon={<ShieldCheck />} title="Grátis continua grátis" text="Lojas no plano Grátis seguem visíveis — só com os limites do plano." />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Regras */}
        <Card>
          <CardHeader>
            <CardTitle>Regras de entrada</CardTitle>
          </CardHeader>
          <CardBody>
            <ActionForm action={saveBillingSettings} className="grid grid-cols-1 gap-4">
              <div className="grid grid-cols-2 items-start gap-3">
                <Field label="Dias de teste grátis" hint="aplicado a planos pagos">
                  <Input name="trialDays" type="number" min={0} max={365} defaultValue={settings.trialDays} />
                </Field>
                <Field label="Plano padrão" hint="para novas lojas">
                  <Select name="defaultPlanId" defaultValue={settings.defaultPlanId ?? ""}>
                    <option value="">Nenhum</option>
                    {b.plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Switch
                name="requireApproval"
                label="Exigir aprovação de novas lojas"
                description="Novos cadastros entram como “Em análise” e só aparecem depois que você aprovar."
                defaultChecked={settings.requireApproval}
              />
              <div>
                <ConfirmSubmit variant="secondary" size="md">
                  Salvar regras
                </ConfirmSubmit>
              </div>
            </ActionForm>
          </CardBody>
        </Card>

        {/* Simulação */}
        <Card className="relative overflow-hidden">
          <CardHeader className="flex-wrap">
            <CardTitle className="flex items-center gap-2">
              <Calculator className="size-4 text-amber" /> Simulação
            </CardTitle>
            {paidPlans.length > 1 && (
              <Segmented
                size="sm"
                className="bg-sunken"
                items={paidPlans.map((p) => ({ label: p.name, href: `/admin/planos?sim=${p.id}`, active: p.id === simPlan?.id }))}
              />
            )}
          </CardHeader>
          <CardBody className="grid grid-cols-1 gap-4">
            {simPlan ? (
              <>
                <p className="text-[13.5px] text-fg-2">
                  {on ? "Com a cobrança ligada, se" : "Se a cobrança fosse ativada hoje e"} as lojas que não pagam assinassem o <b className="text-fg">{simPlan.name}</b>:
                </p>
                <div className="font-display text-[30px] font-bold leading-tight tracking-[-0.045em] sm:text-[36px]">
                  {number(b.freeActive)} lojas × {money(simPlan.priceMonthly)}
                  <span className="block text-amber">= {money(billingProjection(b.freeActive, simPlan.priceMonthly).monthly)}/mês</span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[0.25, 0.5, 1].map((c) => {
                    const pr = billingProjection(b.freeActive, simPlan.priceMonthly, c);
                    return (
                      <Sunken key={c} className="px-3 py-2.5">
                        <div className="font-mono text-[10.5px] uppercase tracking-[.1em] text-fg-3">{c * 100}% aderem</div>
                        <div className="mt-1 font-semibold tabular-nums">{money(pr.monthly)}</div>
                        <div className="text-[11.5px] text-fg-3">{pr.paying} lojas · {money(pr.yearly)}/ano</div>
                      </Sunken>
                    );
                  })}
                </div>
                <p className="text-[12px] text-fg-3">
                  Considera as {number(b.freeActive)} lojas ativas no plano gratuito/teste ou sem assinatura. MRR atual: {money(b.totalMrr)}.
                </p>
              </>
            ) : (
              <p className="text-sm text-fg-3">Crie um plano pago para simular a receita.</p>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Planos */}
      <section>
        <SectionTitle action={<span className="text-[13px] text-fg-3">MRR total {money(b.totalMrr)}</span>}>Planos</SectionTitle>
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
          <div className="grid grid-cols-1 content-start gap-3 md:grid-cols-2 xl:grid-cols-2 2xl:grid-cols-3">
            {b.plans.map((p) => (
              <div
                key={p.id}
                className={cn(
                  "relative flex flex-col rounded-[26px] border-[.5px] bg-card p-5 shadow-mat",
                  p.highlighted ? "border-lavender/50" : "border-line-2",
                  !p.active && "opacity-60",
                  editing?.id === p.id && "ring-2 ring-lavender/60",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="eyebrow !text-[10.5px] !text-fg-3">{p.slug}</span>
                  <div className="flex gap-1.5">
                    {p.highlighted && (
                      <Badge tone="lavender">
                        <Sparkles className="size-3" /> Popular
                      </Badge>
                    )}
                    {settings.defaultPlanId === p.id && <Badge tone="sky">Padrão</Badge>}
                    {!p.active && <Badge>Inativo</Badge>}
                  </div>
                </div>
                <h3 className="mt-3 font-display text-2xl font-bold tracking-[-0.04em]">{p.name}</h3>
                <div className="mt-1 font-display text-[32px] font-bold leading-none tracking-[-0.05em]">
                  {p.priceMonthly ? money(p.priceMonthly) : "R$ 0"}
                  <span className="ml-1 font-sans text-[13px] font-medium tracking-normal text-fg-3">/mês</span>
                </div>
                {p.description && <p className="mt-2 text-[13px] text-fg-3">{p.description}</p>}
                <ul className="mt-4 grid gap-1.5 text-[13px]">
                  {p.features.map((f, i) => (
                    <li key={i} className="flex gap-2 text-fg-2">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-mint" />
                      {f}
                    </li>
                  ))}
                </ul>
                <div className="mt-4 grid grid-cols-2 gap-2 text-[12px]">
                  <Sunken className="px-3 py-2">
                    <div className="text-fg-3">Produtos</div>
                    <b>{p.maxProducts ?? "ilimitado"}</b>
                  </Sunken>
                  <Sunken className="px-3 py-2">
                    <div className="text-fg-3">Cupons</div>
                    <b>{p.maxCoupons ?? "ilimitado"}</b>
                  </Sunken>
                </div>
                <div className="mt-4 flex items-end justify-between gap-3 border-t-[.5px] border-line pt-3">
                  <div className="leading-tight">
                    <b className="font-display text-xl">{number(p.subscribers)}</b>
                    <span className="ml-1 text-[12px] text-fg-3">lojas</span>
                    <div className="text-[11.5px] text-fg-3">
                      {Object.entries(p.byStatus)
                        .map(([s, n]) => `${n} ${SUBSCRIPTION_STATUS_LABEL[s as SubscriptionStatus]?.toLowerCase() ?? s}`)
                        .join(" · ") || "nenhuma assinatura"}
                    </div>
                  </div>
                  <div className="text-right leading-tight">
                    <div className="text-[11px] text-fg-3">MRR</div>
                    <b className="tabular-nums">{money(p.mrr)}</b>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  <ButtonLink href={`/admin/planos?edit=${p.id}`} variant="secondary" size="sm" scroll={false}>
                    <Pencil className="size-3.5" /> Editar
                  </ButtonLink>
                  {p.subscribers === 0 && (
                    <ActionButton action={deletePlan} fields={{ id: p.id }} variant="ghost" confirm="Excluir plano?" confirmLabel="Excluir">
                      Excluir
                    </ActionButton>
                  )}
                </div>
              </div>
            ))}
          </div>
          <Card className="h-fit xl:sticky xl:top-6">
            <CardHeader>
              <CardTitle>{editing ? `Editar ${editing.name}` : "Novo plano"}</CardTitle>
            </CardHeader>
            <CardBody>
              <PlanForm action={savePlan} plan={editing} />
            </CardBody>
          </Card>
        </div>
      </section>
    </div>
  );
}

function Impact({ on, icon, title, text }: { on: boolean; icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="flex gap-3">
      <span className={cn("mt-0.5 grid size-7 shrink-0 place-items-center rounded-full [&_svg]:size-3.5", on ? "bg-white/40" : "bg-sunken text-fg-2")}>
        {icon}
      </span>
      <span>
        <b className="block font-semibold">{title}</b>
        <span className={on ? "opacity-70" : "text-fg-3"}>{text}</span>
      </span>
    </div>
  );
}
