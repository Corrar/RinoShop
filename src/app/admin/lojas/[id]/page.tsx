import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, BadgeCheck, BadgePercent, Car, Eye, MessageCircle, Wallet, Package, Ticket, Star, Heart } from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle, Sunken } from "@/components/ui/card";
import { Table } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { StoreLogo } from "@/components/brand/store-visuals";
import { CategoryIcon } from "@/components/brand/category-icon";
import { ActionButton, ActionForm, ConfirmSubmit } from "@/components/admin/action-form";
import { StatusBadge } from "@/components/admin/bits";
import { offAppReason, SHOP_STATUS, storeAppHref } from "@/components/admin/texts";
import { getStoreDetail, promoState, PROMO_STATE_LABEL } from "@/lib/queries/admin";
import { lastDay } from "@/lib/ad-slots";
import { db } from "@/lib/db";
import { SUBSCRIPTION_STATUS, SUBSCRIPTION_STATUS_LABEL, TRANSACTION_STATUS_LABEL, type SubscriptionStatus, type TransactionStatus } from "@/lib/constants";
import { date, dateTime, money, number, phone, toDateInput } from "@/lib/format";
import { feeRangeText, storeFeeRange } from "@/lib/delivery-text";
import { sum } from "@/lib/finance";
import { approveStore, deleteStore, rejectStore, setStoreStatus, setStoreVerified, updateStoreSubscription } from "../actions";
import { setStoreCity } from "../city-actions";
import { SERVED_CITIES, servedCityByName } from "@/lib/served-cities";
import { ToneStatCard } from "@/components/painel/ui";
import { requireAdmin } from "@/lib/auth";
import { VerificationCard } from "@/components/admin/verification-card";
import { needsVerification, verificationEnabled, verifyStore } from "@/lib/store-verification/run";
import { rateLimit } from "@/lib/rate-limit";
import { contactRate } from "@/lib/kpi";
import { after } from "next/server";

// "Verificar de novo" roda o agente depois da resposta (after): até 5 min
export const maxDuration = 300;

export async function generateMetadata({ params }: PageProps<"/admin/lojas/[id]">): Promise<Metadata> {
  const { id } = await params;
  const s = await db.store.findUnique({ where: { id }, select: { name: true } });
  return { title: s?.name ?? "Loja" };
}

export default async function StoreDetailPage({ params }: PageProps<"/admin/lojas/[id]">) {
  // o layout não roda em navegação de cliente (RSC só do segmento): cada página checa o papel
  const admin = await requireAdmin();
  const { id } = await params;
  const [detail, plans, verification] = await Promise.all([
    getStoreDetail(id),
    db.plan.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true, priceMonthly: true, active: true } }),
    db.storeVerification.findFirst({ where: { storeId: id }, orderBy: { createdAt: "desc" } }),
  ]);
  if (!detail) notFound();
  const { store: s, metrics, revenue } = detail;
  const now = new Date();
  const deleted = s.status === "DELETED";
  const appHref = storeAppHref(s);
  // pago e ainda não começou: excluir a loja estorna (closeStore), e o Pix é devolvido à mão
  const toReturn = sum(s.promotions.filter((p) => promoState(p, now) === "SCHEDULED").flatMap((p) => p.transactions.map((t) => t.amount)));
  // loja em análise com verificação perdida ou que falhou: o admin abrindo a página já retoma
  if (s.status === "PENDING" && (await needsVerification(s.id)) && (await rateLimit(`verify:${s.id}`, 2, 600)).ok)
    after(() => verifyStore(id, { trigger: "retry" }).then(() => undefined));

  return (
    <div className="grid grid-cols-1 gap-6">
      <Link href="/admin/lojas" className="inline-flex w-fit items-center gap-1.5 text-[13px] text-fg-3 hover:text-fg">
        <ArrowLeft className="size-3.5" /> Lojas
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-5">
        <div className="flex min-w-0 items-center gap-4">
          <StoreLogo name={s.name} logoUrl={s.logoUrl} color={s.brandColor} size={64} />
          <div className="min-w-0">
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <StatusBadge status={s.status} label={SHOP_STATUS[s.status]} />
              {s.status === "ACTIVE" && !appHref && <Badge tone="danger">Fora do app: {offAppReason(s)}</Badge>}
              {s.verified && (
                <Badge tone="sky">
                  <BadgeCheck className="size-3" /> Verificada
                </Badge>
              )}
              <Badge>
                <CategoryIcon name={s.category.icon} className="size-3" /> {s.category.name}
              </Badge>
              {s.isTest && <Badge tone="amber">Loja de teste</Badge>}
            </div>
            <h1 className="truncate text-[24px] font-bold tracking-[-0.02em] text-ink sm:text-[30px]">{s.name}</h1>
            <p className="truncate text-[14px] text-fg-3">{s.tagline || "Sem slogan"}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(s.status === "PENDING" || s.status === "REJECTED") && (
            <ActionButton action={approveStore} fields={{ id: s.id }} variant="primary" size="md">
              {s.status === "REJECTED" ? "Aprovar mesmo assim" : "Aprovar loja"}
            </ActionButton>
          )}
          {s.status === "PENDING" && (
            <details className="group open:w-full open:rounded-xl open:border open:border-line open:px-4 open:py-3">
              <summary className="inline-flex h-10 cursor-pointer list-none items-center rounded-xl border border-line px-4 text-[14px] font-medium text-fg-2 hover:text-fg group-open:h-auto group-open:border-0 group-open:px-0">
                Recusar com motivo…
              </summary>
              <ActionForm action={rejectStore} className="mt-3 grid gap-3">
                <input type="hidden" name="id" value={s.id} />
                <Textarea
                  name="reason"
                  rows={2}
                  maxLength={300}
                  className="min-h-16"
                  placeholder="O que o lojista precisa corrigir. Ex.: o CNPJ informado está baixado na Receita."
                />
                <p className="text-[12.5px] text-fg-3">O lojista recebe o motivo no celular e por e-mail. Em branco, vai uma mensagem genérica.</p>
                <div>
                  <ConfirmSubmit variant="danger" size="sm" confirm="O cadastro sai da fila e o lojista recebe o motivo. Recusar?" confirmLabel="Recusar">
                    Recusar
                  </ConfirmSubmit>
                </div>
              </ActionForm>
            </details>
          )}
          {s.status === "ACTIVE" && (
            <ActionButton
              action={setStoreStatus}
              fields={{ id: s.id, status: "SUSPENDED" }}
              variant="outline"
              size="md"
              confirm="A loja some do app. Suspender?"
              confirmLabel="Suspender"
            >
              Suspender
            </ActionButton>
          )}
          {s.status === "SUSPENDED" && (
            <ActionButton action={setStoreStatus} fields={{ id: s.id, status: "ACTIVE" }} variant="primary" size="md">
              Reativar
            </ActionButton>
          )}
          {!deleted && (
            <ActionButton action={setStoreVerified} fields={{ id: s.id, verified: String(!s.verified) }} variant="secondary" size="md">
              <BadgeCheck className="size-4" /> {s.verified ? "Remover selo" : "Verificar"}
            </ActionButton>
          )}
          {appHref && (
            <a href={appHref} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center gap-1.5 rounded-full px-4 text-sm font-semibold text-fg-2 hover:bg-hover hover:text-fg">
              Ver no app <ArrowUpRight className="size-4" />
            </a>
          )}
        </div>
      </header>

      {s.isTest && !deleted && (
        <Card>
          <CardBody className="grid gap-3 sm:flex sm:items-center sm:justify-between">
            <div className="grid gap-1">
              <p className="text-[15px] font-semibold text-ink">Esta é uma loja de teste</p>
              <p className="text-[13.5px] text-fg-2">
                Abre pelo link, recebe pedidos de verdade e funciona como uma loja comum, mas não aparece para os clientes (início, busca, categorias e
                cupons) nem pega vaga do piloto. Para testar como cliente, use outra conta ou uma aba anônima. Quando terminar, exclua a loja.
              </p>
            </div>
            {s.owner.id === admin.id && (
              <a href="/painel" className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-semibold text-on-ink">
                Abrir o painel <ArrowUpRight className="size-4" />
              </a>
            )}
          </CardBody>
        </Card>
      )}

      {(s.status === "PENDING" || verification) && !deleted && (
        <VerificationCard storeId={s.id} v={verification} enabled={verificationEnabled()} />
      )}

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <ToneStatCard
          label="Visitas · 30 dias"
          icon={<Eye />}
          tone="amber"
          value={number(metrics.views)}
          rows={[
            { label: "Cupons copiados", value: number(metrics.coupons) },
            { label: "Favoritos", value: number(metrics.favorites) },
          ]}
        />
        <ToneStatCard
          label="Contatos · 30 dias"
          icon={<MessageCircle />}
          tone="lavender"
          value={number(metrics.contacts)}
          rows={[
            { label: "WhatsApp", value: number(metrics.whatsapp) },
            { label: "Conversão", value: metrics.views ? `${(contactRate(metrics.contacts, metrics.views) * 100).toFixed(1).replace(".", ",")}%` : "—" },
          ]}
        />
        <ToneStatCard
          label="Receita gerada"
          icon={<Wallet />}
          tone="mint"
          value={money(revenue.paid)}
          rows={[
            { label: "Compras pagas", value: number(revenue.paidCount) },
            { label: "Estornado", value: money(revenue.refunded) },
          ]}
        />
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="grid grid-cols-1 min-w-0 content-start gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Informações</CardTitle>
            </CardHeader>
            <CardBody>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-[13.5px] sm:grid-cols-2">
                <Info label="Razão social" value={s.legalName} />
                <Info label="CNPJ/CPF" value={s.document} />
                <Info label="Endereço" value={[s.address, s.neighborhood].filter(Boolean).join(" · ")} />
                <Info label="Cidade" value={`${s.city} - ${s.state}`} />
                <Info label="WhatsApp" value={phone(s.whatsapp)} />
                <Info label="Telefone" value={phone(s.phone)} />
                <Info label="Instagram" value={s.instagram ? `@${s.instagram}` : null} />
                <Info label="E-mail" value={s.email} />
                <Info label="Entrega" value={s.deliveryAvailable ? `Sim · ${feeRangeText(storeFeeRange(s))}` : "Não"} />
                <Info label="Cadastro" value={date(s.createdAt)} />
                <Info
                  label="Termos aceitos"
                  value={s.termsAcceptedAt ? `${dateTime(s.termsAcceptedAt)} · versão ${s.termsVersion}` : "Sem registro (anterior ao aceite ou criada pelo admin)"}
                />
              </dl>
              {!deleted && (
                <ActionForm action={setStoreCity} className="mt-5 border-t border-line pt-4">
                  <input type="hidden" name="id" value={s.id} />
                  <div className="flex flex-wrap items-end gap-3">
                    <Field label="Corrigir a cidade" className="min-w-0 flex-1 basis-52">
                      {/* a chave refaz o campo quando a cidade muda (senão ele volta a mostrar a antiga) */}
                      <Select key={`${s.city}-${s.state}`} name="cityId" defaultValue={servedCityByName(s.city, s.state)?.id ?? ""} required>
                        <option value="" disabled>
                          Escolha a cidade
                        </option>
                        {SERVED_CITIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name} - {c.uf}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <ConfirmSubmit size="md" className="h-11" confirm="A loja passa a aparecer só nessa cidade. Trocar?" confirmLabel="Trocar" confirmVariant="primary">
                      Trocar cidade
                    </ConfirmSubmit>
                  </div>
                  <p className="mt-2 text-[12px] text-fg-3">A loja muda de vitrine, o horário segue o relógio da cidade e o ponto no mapa é procurado de novo.</p>
                </ActionForm>
              )}
              <div className="mt-5 flex flex-wrap gap-2">
                <Badge><Package className="size-3" /> {s._count.products} produtos</Badge>
                {(s.sellsVehicles || s._count.vehicles > 0) && <Badge><Car className="size-3" /> {s._count.vehicles} veículos</Badge>}
                <Badge><Ticket className="size-3" /> {s._count.coupons} cupons</Badge>
                {s._count.deals > 0 && <Badge><BadgePercent className="size-3" /> {s._count.deals} {s._count.deals === 1 ? "promoção" : "promoções"}</Badge>}
                <Badge><Star className="size-3" /> {s.ratingAvg.toFixed(1)} · {s._count.reviews} avaliações</Badge>
                <Badge><Heart className="size-3" /> {s._count.favorites} favoritos</Badge>
              </div>
            </CardBody>
          </Card>

          <Card className="overflow-hidden">
            <CardHeader>
              <CardTitle>Destaques comprados</CardTitle>
              <Badge>{s.promotions.length}</Badge>
            </CardHeader>
            {s.promotions.length === 0 ? (
              <CardBody>
                <p className="text-sm text-fg-3">Esta loja ainda não comprou destaques.</p>
              </CardBody>
            ) : (
              <Table className="pt-3 [&_table]:min-w-[440px]">
                <thead>
                  <tr>
                    <th>Destaque</th>
                    <th>Status</th>
                    <th className="text-right">Cliques</th>
                    <th className="text-right">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {s.promotions.map((p) => {
                    const st = promoState(p, now);
                    return (
                      <tr key={p.id}>
                        <td className="min-w-[220px]">
                          <div className="font-medium">{p.title}</div>
                          <div className="text-[12px] text-fg-3">
                            {p.adProduct.name} · {date(p.startsAt, { day: "2-digit", month: "short" })} →{" "}
                            {date(lastDay(p.endsAt), { day: "2-digit", month: "short", year: "2-digit" })}
                          </div>
                        </td>
                        <td>
                          <StatusBadge status={st} label={PROMO_STATE_LABEL[st]} />
                        </td>
                        <td className="text-right tabular-nums">{number(p.clicks)}</td>
                        <td className="text-right font-semibold tabular-nums">{money(p.amount)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            )}
          </Card>

          <Card className="overflow-hidden">
            <CardHeader>
              <CardTitle>Últimas transações</CardTitle>
              <Link href={`/admin/financeiro?tab=receitas&periodo=tudo&loja=${encodeURIComponent(s.name)}`} className="text-[13px] text-fg-3 hover:text-fg">
                ver todas
              </Link>
            </CardHeader>
            {s.transactions.length === 0 ? (
              <CardBody>
                <p className="text-sm text-fg-3">Nenhuma transação.</p>
              </CardBody>
            ) : (
              <Table className="pt-3 [&_table]:min-w-[440px]">
                <thead>
                  <tr>
                    <th>Data</th>
                    <th>Descrição</th>
                    <th>Status</th>
                    <th className="text-right">Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {s.transactions.map((t) => (
                    <tr key={t.id}>
                      <td className="whitespace-nowrap tabular-nums text-[12px] text-fg-2">{date(t.paidAt ?? t.createdAt, { day: "2-digit", month: "2-digit", year: "2-digit" })}</td>
                      <td className="min-w-[180px] text-fg-2">{t.description}</td>
                      <td>
                        <StatusBadge status={t.status} label={TRANSACTION_STATUS_LABEL[t.status as TransactionStatus] ?? t.status} />
                      </td>
                      <td className="text-right font-semibold tabular-nums">{money(t.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
          </Card>
        </div>

        <div className="grid grid-cols-1 content-start gap-4">
          <Card>
            <CardHeader>
              <CardTitle>Responsável</CardTitle>
              {!s.owner.active && <Badge tone="danger">Inativo</Badge>}
            </CardHeader>
            <CardBody className="grid grid-cols-1 gap-1 text-[13.5px]">
              <b className="text-[15px] font-semibold">{s.owner.name}</b>
              <span className="text-fg-2">{s.owner.email}</span>
              {s.owner.phone && <span className="text-fg-3">{phone(s.owner.phone)}</span>}
              <span className="text-[12px] text-fg-3">Conta criada em {date(s.owner.createdAt)}</span>
              <span className="text-[12px] text-fg-3">
                {s.owner.termsAcceptedAt
                  ? `Aceitou os termos em ${dateTime(s.owner.termsAcceptedAt)} (versão ${s.owner.termsVersion})`
                  : "Sem registro de aceite dos termos (conta anterior)"}
              </span>
              <Link href={`/admin/usuarios?q=${encodeURIComponent(s.owner.email)}`} className="mt-2 text-[13px] text-fg-3 hover:text-fg">
                Gerenciar usuário →
              </Link>
            </CardBody>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Plano e assinatura</CardTitle>
              {s.subscription && (
                <StatusBadge
                  status={s.subscription.status}
                  label={SUBSCRIPTION_STATUS_LABEL[s.subscription.status as SubscriptionStatus] ?? s.subscription.status}
                />
              )}
            </CardHeader>
            <CardBody>
              <Sunken className="flex items-center justify-between px-4 py-3">
                <span>
                  <span className="block text-[12px] text-fg-3">Plano atual</span>
                  <b className="text-lg">{s.subscription?.plan.name ?? "Sem assinatura"}</b>
                </span>
                <span className="text-right tabular-nums text-[12.5px] text-fg-2">
                  {s.subscription ? `${money(s.subscription.plan.priceMonthly)}/mês` : "—"}
                </span>
              </Sunken>
              {!deleted && (
              <ActionForm action={updateStoreSubscription} className="mt-4 grid grid-cols-1 gap-3">
                <input type="hidden" name="storeId" value={s.id} />
                <Field label="Plano">
                  <Select name="planId" defaultValue={s.subscription?.planId ?? plans[0]?.id}>
                    {plans.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} — {money(p.priceMonthly)}/mês{p.active ? "" : " (inativo)"}
                      </option>
                    ))}
                  </Select>
                </Field>
                <div className="grid grid-cols-2 items-start gap-3">
                  <Field label="Status">
                    <Select name="status" defaultValue={s.subscription?.status ?? "FREE"}>
                      {SUBSCRIPTION_STATUS.map((st) => (
                        <option key={st} value={st}>
                          {SUBSCRIPTION_STATUS_LABEL[st]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Vence em">
                    <Input type="date" name="currentPeriodEnd" defaultValue={toDateInput(s.subscription?.currentPeriodEnd)} />
                  </Field>
                </div>
                <p className="text-[12px] text-fg-3">
                  Ajuste manual — use para cortesias ou pagamentos feitos fora do app. Não gera cobrança.
                </p>
                <div>
                  <ConfirmSubmit variant="primary" size="md">
                    Salvar assinatura
                  </ConfirmSubmit>
                </div>
              </ActionForm>
              )}
            </CardBody>
          </Card>

          {!deleted && (
          <Card className="border-danger/30">
            <CardHeader>
              <CardTitle className="text-danger!">Zona de perigo</CardTitle>
            </CardHeader>
            <CardBody className="grid grid-cols-1 gap-3 text-[13px] text-fg-3">
              <p>
                Excluir tira a loja do app, do painel do lojista e das listas, e cancela os pedidos em aberto. Pedidos,
                avaliações e o livro-caixa continuam guardados. O endereço da loja fica livre para outra.
              </p>
              {toReturn > 0 && (
                <p className="font-medium text-ink">
                  Esta loja pagou {money(toReturn)} por destaque que ainda não começou. Ao excluir, o pagamento vira estornado e você devolve o Pix pelo
                  banco.
                </p>
              )}
              <ActionButton
                action={deleteStore}
                fields={{ id: s.id }}
                variant="danger"
                size="md"
                confirm={`Excluir ${s.name}?`}
                confirmLabel="Excluir loja"
                goTo="/admin/lojas"
              >
                Excluir loja
              </ActionButton>
            </CardBody>
          </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="grid grid-cols-1 gap-0.5">
      <dt className="text-[12px] text-fg-3">{label}</dt>
      <dd className="truncate">{value || <span className="text-fg-3">—</span>}</dd>
    </div>
  );
}
