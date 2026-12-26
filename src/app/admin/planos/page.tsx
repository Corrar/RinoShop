import type { Metadata } from "next";
import { Calculator, Check, EyeOff, Lock, Pencil, Power, ShieldCheck, Sparkles } from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle, Sunken } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { ButtonLink } from "@/components/ui/button";
import { Field, Input, Select, Switch } from "@/components/ui/field";
import { ActionButton, ActionForm, ConfirmSubmit } from "@/components/admin/action-form";
import { EditCard } from "@/components/admin/edit-card";
import { PlanForm } from "@/components/admin/plan-form";
import { plural } from "@/components/admin/texts";
import { SectionTitle, sp } from "@/components/admin/bits";
import { billingProjection, getPlansBoard } from "@/lib/queries/admin";
import { SUBSCRIPTION_STATUS_LABEL, type SubscriptionStatus } from "@/lib/constants";
import { money, number } from "@/lib/format";
import { cn } from "@/lib/utils";
import { deletePlan, saveBillingSettings, savePlan, setBillingEnabled } from "./actions";
import { ChipLinks, IconChip } from "@/components/painel/ui";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Planos" };

export default async function PlansPage({ searchParams }: PageProps<"/admin/planos">) {
  // o layout não roda em navegação de cliente (RSC só do segmento): cada página checa o papel
  await requireAdmin();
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
        emoji="💎" title="Planos e assinaturas"
        description="No lançamento, todas as lojas usam o Vitraa de graça. Quando a cidade estiver usando, ligue a cobrança e as lojas passam a assinar um plano."
      />

      {/* Grande switch da cobrança */}
      <section className="relative overflow-hidden rounded-[20px] bg-card shadow-float p-6 sm:p-8">
        <i className={cn("absolute inset-x-0 top-0 h-1", on ? "bg-mint" : "bg-line-2")} aria-hidden />
        <div className="relative grid gap-6 lg:grid-cols-[1fr_auto] lg:items-center">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <IconChip tone={on ? "mint" : "slate"} size="sm">
                <Power />
              </IconChip>
              <span className="text-[13.5px] font-medium text-fg-2">Cobrança de assinaturas</span>
            </div>
            <h2 className="mt-4 flex items-center gap-3 text-[30px] font-extrabold leading-none tracking-[-0.02em] text-ink sm:text-[38px]">
              {on ? "Ligada" : "Desligada"}
              <span
                className={cn(
                  "rounded-full px-2.5 py-1 text-[12px] font-semibold tracking-normal",
                  on ? "bg-mint-soft text-mint-deep" : "bg-sunken text-fg-2",
                )}
              >
                {on ? "lojas pagam plano" : "lançamento grátis"}
              </span>
            </h2>
            <p className="mt-3 max-w-2xl text-[14px] leading-relaxed text-fg-2">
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
                on ? "bg-mint" : "bg-line-2",
              )}
            >
              <span
                className={cn(
                  "block size-9 rounded-full bg-white shadow-sm transition-transform duration-300 ease-spring",
                  on && "translate-x-8",
                )}
              />
            </span>
            <ActionButton
              action={setBillingEnabled}
              fields={{ enabled: on ? "false" : "true" }}
              variant={on ? "outline" : "primary"}
              confirmVariant={on ? "danger" : "primary"}
              size="md"
              confirm={on ? "Desligar e liberar todas as lojas?" : `Ligar agora? ${b.wouldHide} loja(s) sairiam do app.`}
              confirmLabel={on ? "Desligar" : "Ligar cobrança"}
            >
              {on ? "Desligar cobrança" : "Ligar cobrança"}
            </ActionButton>
          </div>
        </div>
        <div className="relative mt-6 grid gap-4 border-t border-line pt-5 text-[13px] sm:grid-cols-3">
          <Impact icon={<EyeOff />} title={`${b.wouldHide} loja(s) somem do app`} text="Assinaturas com pagamento pendente, canceladas ou com teste vencido deixam de aparecer." />
          <Impact icon={<Lock />} title="Limites passam a valer" text="Máximo de produtos e cupons de cada plano é aplicado no painel do lojista." />
          <Impact icon={<ShieldCheck />} title="Grátis continua grátis" text="Lojas no plano Grátis seguem visíveis — só com os limites do plano." />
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
                description="Novos cadastros entram como “Em análise” e só aparecem depois que você aprovar. Com a chave da Anthropic configurada, o agente confere toda loja nova e aprova sozinho quando está tudo certo."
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
              <Calculator className="size-4 text-coral" /> Simulação
            </CardTitle>
            {paidPlans.length > 1 && (
              <ChipLinks
                items={paidPlans.map((p) => ({ label: p.name, href: `/admin/planos?sim=${p.id}`, active: p.id === simPlan?.id }))}
              />
            )}
          </CardHeader>
          <CardBody className="@container grid grid-cols-1 gap-4">
            {simPlan ? (
              <>
                <p className="text-[13.5px] text-fg-2">
                  {on ? "Com a cobrança ligada, se" : "Se a cobrança fosse ativada hoje e"} as lojas que não pagam assinassem o <b className="text-fg">{simPlan.name}</b>:
                </p>
                <div className="text-[26px] font-extrabold leading-tight tracking-[-0.02em] text-ink sm:text-[32px]">
                  <span className="text-fg-2">{number(b.freeActive)} lojas × {money(simPlan.priceMonthly)}</span>
                  <span className="block text-mint-deep">= {money(billingProjection(b.freeActive, simPlan.priceMonthly).monthly)}/mês</span>
                </div>
                {/* pela largura do cartão, não da tela: três lado a lado só onde o valor cabe inteiro */}
                <div className="grid grid-cols-1 gap-2 @min-[400px]:grid-cols-3">
                  {[0.25, 0.5, 1].map((c) => {
                    const pr = billingProjection(b.freeActive, simPlan.priceMonthly, c);
                    return (
                      <Sunken key={c} className="px-3 py-2.5">
                        <div className="text-[12px] font-medium text-fg-2">{c * 100}% aderem</div>
                        <div className="mt-1 whitespace-nowrap font-bold text-ink tabular-nums">{money(pr.monthly)}</div>
                        <div className="text-[11.5px] text-fg-2">
                          {plural(pr.paying, "loja", "lojas")} · <span className="whitespace-nowrap">{money(pr.yearly)}/ano</span>
                        </div>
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
                  "relative flex flex-col rounded-2xl bg-card p-5",
                  p.highlighted ? "border-2 border-coral" : "border border-line",
                  !p.active && "opacity-60",
                  editing?.id === p.id && "ring-4 ring-coral/15",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] text-fg-2">/{p.slug}</span>
                  <div className="flex gap-1.5">
                    {p.highlighted && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-coral px-2 py-0.5 text-[11.5px] font-semibold text-white">
                        <Sparkles className="size-3" /> Popular
                      </span>
                    )}
                    {settings.defaultPlanId === p.id && <Badge tone="sky">Padrão</Badge>}
                    {!p.active && <Badge>Inativo</Badge>}
                  </div>
                </div>
                <h3 className="mt-3 text-xl font-bold text-ink">{p.name}</h3>
                <div className="mt-1 text-[30px] font-extrabold leading-none tracking-[-0.02em] text-ink">
                  {p.priceMonthly ? money(p.priceMonthly) : "R$ 0"}
                  <span className="ml-1 text-[13px] font-medium tracking-normal text-fg-2">/mês</span>
                </div>
                {p.description && <p className="mt-2 text-[13px] text-fg-2">{p.description}</p>}
                <ul className="mt-4 grid gap-1.5 text-[13px]">
                  {p.features.map((f, i) => (
                    <li key={i} className="flex gap-2 text-fg">
                      <Check className="mt-0.5 size-3.5 shrink-0 text-mint" strokeWidth={3} />
                      {f}
                    </li>
                  ))}
                </ul>
                <div className="mt-4 grid grid-cols-2 gap-2 text-[12px]">
                  <Sunken className="px-3 py-2">
                    <div className="text-fg-2">Produtos</div>
                    <b className="text-ink">{p.maxProducts ?? "ilimitado"}</b>
                  </Sunken>
                  <Sunken className="px-3 py-2">
                    <div className="text-fg-2">Cupons</div>
                    <b className="text-ink">{p.maxCoupons ?? "ilimitado"}</b>
                  </Sunken>
                </div>
                <div className="mt-4 flex items-end justify-between gap-3 border-t border-line pt-3">
                  <div className="leading-tight">
                    <b className="text-xl text-ink">{number(p.subscribers)}</b>
                    <span className="ml-1 text-[12px] text-fg-2">lojas</span>
                    <div className="text-[11.5px] text-fg-2">
                      {Object.entries(p.byStatus)
                        .map(([s, n]) => `${n} ${SUBSCRIPTION_STATUS_LABEL[s as SubscriptionStatus]?.toLowerCase() ?? s}`)
                        .join(" · ") || (p.inUse ? "só loja de teste ou excluída" : "nenhuma assinatura")}
                    </div>
                  </div>
                  <div className="text-right leading-tight">
                    <div className="text-[11.5px] text-fg-2">MRR</div>
                    <b className="text-mint-deep tabular-nums">{money(p.mrr)}</b>
                  </div>
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  <ButtonLink href={`/admin/planos?edit=${p.id}`} replace={Boolean(editing)} variant="outline" size="sm" scroll={false}>
                    <Pencil className="size-3.5" /> Editar
                  </ButtonLink>
                  {!p.inUse && (
                    <ActionButton action={deletePlan} fields={{ id: p.id }} variant="ghost" confirm="Excluir plano?" confirmLabel="Excluir">
                      Excluir
                    </ActionButton>
                  )}
                </div>
              </div>
            ))}
          </div>
          <EditCard editing={editing?.id ?? null}>
            <Card>
              <CardHeader>
                <CardTitle>{editing ? `Editar ${editing.name}` : "Novo plano"}</CardTitle>
              </CardHeader>
              <CardBody>
                <PlanForm action={savePlan} plan={editing} />
              </CardBody>
            </Card>
          </EditCard>
        </div>
      </section>
    </div>
  );
}

function Impact({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-sunken text-fg-2 [&_svg]:size-4">
        {icon}
      </span>
      <span>
        <b className="block font-semibold text-ink">{title}</b>
        <span className="text-fg-2">{text}</span>
      </span>
    </div>
  );
}
