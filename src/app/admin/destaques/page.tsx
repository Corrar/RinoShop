import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Clock3, Megaphone } from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle, Sunken } from "@/components/ui/card";
import { EmptyState, PageHeader, Table } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Field, Input, Switch, Textarea } from "@/components/ui/field";
import { StoreLogo } from "@/components/brand/store-visuals";
import { ActionButton, ActionForm, ConfirmSubmit } from "@/components/admin/action-form";
import { HeroBannerPreview } from "@/components/painel/ad-preview";
import { Kpi, Meter, OffAppBadge, SectionTitle, StatusBadge } from "@/components/admin/bits";
import { endAdQuestion, plural } from "@/components/admin/texts";
import { AD_SHOWN, adPlaceName, adPlaces, fullestPlace, lastDay } from "@/lib/ad-slots";
import { adHasArt } from "@/lib/ad-templates";
import { db } from "@/lib/db";
import { getPromotionsBoard, PROMO_STATE_LABEL } from "@/lib/queries/admin";
import { AD_TYPE_LABEL, TRANSACTION_STATUS_LABEL, type AdType, type TransactionStatus } from "@/lib/constants";
import { centsToInput, date, money, number, percent, relative } from "@/lib/format";
import { occupancy, sum } from "@/lib/finance";
import { approvePromotion, endPromotion, expirePromotions, rejectPromotion, updateAdProduct } from "./actions";
import { PALETTE } from "@/components/painel/ui";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Destaques" };

const DAY = 86_400_000;
const daysLeft = (d: Date, now: Date) => Math.max(0, Math.ceil((d.getTime() - now.getTime()) / DAY));
const ctr = (clicks: number, impressions: number) => (impressions > 0 ? clicks / impressions : 0);
const paidFor = (p: { transactions: { status: string; amount: number }[] }) => sum(p.transactions.filter((t) => t.status === "PAID").map((t) => t.amount));

export default async function PromotionsPage() {
  // o layout não roda em navegação de cliente (RSC só do segmento): cada página checa o papel
  await requireAdmin();
  const b = await getPromotionsBoard();
  const now = new Date();
  // o que a arte do banner mostra além do que a fila já traz: o cupom e a ilustração da categoria
  const pendingArt = new Map(
    (
      await db.promotion.findMany({
        where: { id: { in: b.pending.map((p) => p.id) } },
        select: { id: true, coupon: { select: { code: true } }, store: { select: { category: { select: { slug: true, name: true, icon: true } } } } },
      })
    ).map((p) => [p.id, p]),
  );
  // as vagas são de cada cidade (e categoria): o medidor mostra o lugar mais cheio, não a soma de todos
  const onAir = await db.promotion.findMany({
    where: { id: { in: b.live.map((p) => p.id) }, store: { deletedAt: null, isTest: false } },
    select: { adProductId: true, store: { select: { city: true, state: true, categoryId: true, category: { select: { name: true } } } } },
  });
  const spaces = b.adProducts.map((a) => {
    const top = fullestPlace(a.type, onAir.filter((p) => p.adProductId === a.id).map((p) => p.store));
    return { ...a, places: adPlaces(a), used: top?.used ?? 0, place: top && adPlaceName(a.type, top.store) };
  });
  const totalRevenue = sum(b.adProducts.map((a) => a.revenue));
  const liveImpressions = sum(b.live.map((p) => p.impressions));
  const liveClicks = sum(b.live.map((p) => p.clicks));

  return (
    <div className="grid grid-cols-1 gap-8">
      <PageHeader
        eyebrow="Operação"
        emoji="📣" title="Destaques"
        description="Aprove os anúncios pagos pelas lojas, acompanhe o desempenho e defina preços e vagas de cada espaço."
        actions={
          b.staleCount > 0 ? (
            <ActionButton action={expirePromotions} fields={{}} variant="outline" size="md">
              <Clock3 className="size-4" /> Encerrar {b.staleCount} vencido{b.staleCount === 1 ? "" : "s"}
            </ActionButton>
          ) : undefined
        }
      />

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <Kpi label="Em análise" emoji="⏳" value={b.pending.length} hint="aguardando você" />
        <Kpi label="No ar agora" emoji="🔥" value={b.live.length} hint={`CTR médio ${percent(ctr(liveClicks, liveImpressions))}`} />
        <Kpi label="Agendados" emoji="📅" value={b.scheduled.length} hint="começam em breve" />
        <Kpi label="Receita de destaques" emoji="💰" value={money(totalRevenue)} hint="desde o início" />
      </div>

      {/* Fila de aprovação */}
      <section id="fila">
        <SectionTitle action={<Badge tone={b.pending.length ? "amber" : "mint"}>{b.pending.length || "fila vazia"}</Badge>}>
          Fila de aprovação
        </SectionTitle>
        {b.pending.length === 0 ? (
          <EmptyState icon={<CheckCircle2 />} title="Nenhum destaque aguardando" description="Quando uma loja comprar um destaque, ele aparece aqui para você revisar o conteúdo." />
        ) : (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            {b.pending.map((p) => {
              const paid = p.transactions.find((t) => t.status === "PAID");
              const art = pendingArt.get(p.id);
              return (
                <Card key={p.id} className="overflow-hidden">
                  <div className="p-3 pb-0">
                    {adHasArt(p.adProduct.type) ? (
                      <HeroBannerPreview creative={{ ...p, couponCode: art?.coupon?.code }} store={{ ...p.store, category: art?.store.category }} />
                    ) : (
                      <Sunken className="px-4 py-3 text-[13px] leading-relaxed text-fg-2">
                        O cliente vê o cartão normal da loja, com o selo “Patrocinado”. A loja chamou este anúncio de “{p.title}”.
                      </Sunken>
                    )}
                  </div>
                  <CardBody className="grid grid-cols-1 gap-4">
                    <div className="flex items-center gap-3">
                      <StoreLogo name={p.store.name} logoUrl={p.store.logoUrl} color={p.store.brandColor} size={36} />
                      <div className="min-w-0 flex-1 leading-tight">
                        <Link href={`/admin/lojas/${p.store.id}`} className="block truncate font-semibold hover:underline">
                          {p.store.name}
                        </Link>
                        <small className="text-[12px] text-fg-3">
                          {p.adProduct.name} · enviado {relative(p.createdAt)}
                        </small>
                      </div>
                      <div className="text-right">
                        <b className="mb-1 block text-lg font-bold text-ink tabular-nums">{money(p.amount)}</b>
                        {paid ? (
                          <Badge tone="mint">Pago</Badge>
                        ) : (
                          <Badge>{p.transactions[0] ? TRANSACTION_STATUS_LABEL[p.transactions[0].status as TransactionStatus] : "Sem pagamento"}</Badge>
                        )}
                      </div>
                    </div>
                    <OffAppBadge store={p.store} className="justify-self-start" />
                    <Sunken className="grid grid-cols-3 divide-x divide-line py-2.5 text-center text-[12.5px]">
                      <span>
                        <span className="block text-fg-3">Início</span>
                        <b>{date(p.startsAt, { day: "2-digit", month: "short" })}</b>
                      </span>
                      <span>
                        <span className="block text-fg-3">Fim</span>
                        <b>{date(lastDay(p.endsAt), { day: "2-digit", month: "short" })}</b>
                      </span>
                      <span>
                        <span className="block text-fg-3">Duração</span>
                        <b>{p.days} dias</b>
                      </span>
                    </Sunken>
                    <div className="flex flex-wrap items-start gap-3">
                      <ActionButton action={approvePromotion} fields={{ id: p.id }} variant="primary" size="md">
                        <CheckCircle2 className="size-4" /> Aprovar
                      </ActionButton>
                    </div>
                    <details className="group rounded-xl border border-line px-4 py-3">
                      <summary className="cursor-pointer list-none text-[13px] font-medium text-fg-2 hover:text-fg">
                        Recusar com motivo{paid ? " (estorna o pagamento)" : ""}…
                      </summary>
                      <ActionForm action={rejectPromotion} className="mt-3 grid gap-3">
                        <input type="hidden" name="id" value={p.id} />
                        <Textarea name="reason" rows={2} className="min-h-16" placeholder="Ex.: imagem com baixa qualidade, texto com preço enganoso…" required minLength={5} />
                        <div>
                          <ConfirmSubmit variant="danger" size="sm" confirm={paid ? `Recusar e estornar ${money(paid.amount)}?` : "Recusar destaque?"} confirmLabel="Recusar">
                            Recusar
                          </ConfirmSubmit>
                        </div>
                      </ActionForm>
                    </details>
                  </CardBody>
                </Card>
              );
            })}
          </div>
        )}
      </section>

      {/* No ar */}
      <section>
        <SectionTitle action={<Badge tone="mint">{b.live.length} no ar</Badge>}>No ar agora</SectionTitle>
        <Card className="overflow-hidden">
          {b.live.length === 0 ? (
            <CardBody>
              <p className="text-sm text-fg-3">Nenhum destaque no ar.</p>
            </CardBody>
          ) : (
            <>
            {/* celular: cartões */}
            <ul className="divide-y divide-line sm:hidden">
              {b.live.map((p) => {
                const left = daysLeft(p.endsAt, now);
                return (
                  // flex-wrap: a pergunta do "Encerrar" desce para a linha de baixo em vez de espremer o texto
                  <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3.5">
                    <i className="size-10 shrink-0 rounded-xl ring-1 ring-black/5" style={{ background: p.bgColor }} />
                    <div className="grid min-w-0 grow basis-32 grid-cols-[minmax(0,1fr)] gap-0.5 leading-tight">
                      <b className="truncate text-[14px] font-semibold text-ink">{p.title}</b>
                      <small className="truncate text-[12px] text-fg-2">
                        {p.store.name} · {AD_TYPE_LABEL[p.adProduct.type as AdType] ?? p.adProduct.name}
                      </small>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-fg-3 tabular-nums">
                        <Badge tone={left <= 2 ? "coral" : left <= 7 ? "amber" : "neutral"}>
                          {left === 0 ? "acaba hoje" : `${left} dia${left === 1 ? "" : "s"}`}
                        </Badge>
                        <span>
                          {number(p.clicks)} cliques · CTR <b className="font-semibold text-ink">{percent(ctr(p.clicks, p.impressions))}</b>
                        </span>
                        <OffAppBadge store={p.store} />
                      </span>
                    </div>
                    <ActionButton action={endPromotion} fields={{ id: p.id }} variant="ghost" confirm={endAdQuestion("LIVE", paidFor(p))} confirmLabel="Encerrar">
                      Encerrar
                    </ActionButton>
                  </li>
                );
              })}
            </ul>
            <Table className="hidden pt-4 sm:block">
              <thead>
                <tr>
                  <th>Destaque</th>
                  <th>Espaço</th>
                  <th className="text-right">Impressões</th>
                  <th className="text-right">Cliques</th>
                  <th className="text-right">CTR</th>
                  <th>Termina</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {b.live.map((p) => {
                  const left = daysLeft(p.endsAt, now);
                  return (
                    <tr key={p.id}>
                      <td>
                        <div className="flex min-w-[200px] items-center gap-3">
                          <i className="size-8 shrink-0 rounded-xl" style={{ background: p.bgColor }} />
                          <span className="grid grid-cols-1 min-w-0 leading-tight">
                            <b className="truncate font-semibold">{p.title}</b>
                            <Link href={`/admin/lojas/${p.store.id}`} className="truncate text-[12px] text-fg-3 hover:text-fg">
                              {p.store.name}
                            </Link>
                            <OffAppBadge store={p.store} className="mt-1 justify-self-start" />
                          </span>
                        </div>
                      </td>
                      <td className="whitespace-nowrap text-fg-2">{AD_TYPE_LABEL[p.adProduct.type as AdType] ?? p.adProduct.name}</td>
                      <td className="text-right tabular-nums">{number(p.impressions)}</td>
                      <td className="text-right tabular-nums">{number(p.clicks)}</td>
                      <td className="text-right font-semibold tabular-nums">{percent(ctr(p.clicks, p.impressions))}</td>
                      <td>
                        <Badge tone={left <= 2 ? "coral" : left <= 7 ? "amber" : "neutral"}>
                          {left === 0 ? "hoje" : `em ${left} dia${left === 1 ? "" : "s"}`}
                        </Badge>
                      </td>
                      <td className="text-right">
                        <ActionButton action={endPromotion} fields={{ id: p.id }} variant="ghost" confirm={endAdQuestion("LIVE", paidFor(p))} confirmLabel="Encerrar">
                          Encerrar
                        </ActionButton>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
            </>
          )}
        </Card>
      </section>

      {/* Agendados */}
      {b.scheduled.length > 0 && (
        <section>
          <SectionTitle>Agendados</SectionTitle>
          <Card className="overflow-hidden">
            <Table className="pt-4">
              <thead>
                <tr>
                  <th>Destaque</th>
                  <th>Espaço</th>
                  <th>Começa</th>
                  <th>Termina</th>
                  <th className="text-right">Valor</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {b.scheduled.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="flex min-w-[200px] items-center gap-3">
                        <i className="size-8 shrink-0 rounded-xl" style={{ background: p.bgColor }} />
                        <span className="grid grid-cols-1 min-w-0 leading-tight">
                          <b className="truncate font-semibold">{p.title}</b>
                          <span className="truncate text-[12px] text-fg-3">{p.store.name}</span>
                          <OffAppBadge store={p.store} className="mt-1 justify-self-start" />
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap text-fg-2">{AD_TYPE_LABEL[p.adProduct.type as AdType] ?? p.adProduct.name}</td>
                    <td className="whitespace-nowrap">em {daysLeft(p.startsAt, now)} dia(s) · {date(p.startsAt, { day: "2-digit", month: "short" })}</td>
                    <td className="whitespace-nowrap text-fg-2">{date(lastDay(p.endsAt), { day: "2-digit", month: "short" })}</td>
                    <td className="text-right font-semibold tabular-nums">{money(p.amount)}</td>
                    <td className="text-right">
                      <ActionButton action={endPromotion} fields={{ id: p.id }} variant="ghost" confirm={endAdQuestion("SCHEDULED", paidFor(p))}>
                        Cancelar
                      </ActionButton>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
        </section>
      )}

      {/* Produtos de mídia */}
      <section>
        <SectionTitle>Espaços à venda · preços e vagas</SectionTitle>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {spaces.map((a) => (
            <Card key={a.id}>
              <CardHeader>
                <div className="min-w-0">
                  <div className="mb-1 text-[12px] font-medium text-fg-2">{AD_TYPE_LABEL[a.type as AdType] ?? a.type}</div>
                  <CardTitle className="truncate">{a.name}</CardTitle>
                </div>
                <Badge tone={a.active ? "mint" : "neutral"}>{a.active ? "À venda" : "Pausado"}</Badge>
              </CardHeader>
              <CardBody className="grid grid-cols-1 gap-4">
                <div className="grid grid-cols-1 gap-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-[12.5px] text-fg-3">
                    <span className="min-w-0">{a.place ? `Mais cheio agora: ${a.place}` : "Nenhum anúncio no ar"}</span>
                    <span className="shrink-0 tabular-nums text-fg-2">
                      {a.used} de {a.places}
                    </span>
                  </div>
                  <Meter value={occupancy(a.used, a.places)} color={a.used >= a.places ? PALETTE.coral : PALETTE.mint} />
                  <div className="flex justify-between text-[12px] text-fg-3">
                    <span>{plural(a._count.promotions, "vendido", "vendidos")}</span>
                    <span>{money(a.revenue)} faturados</span>
                  </div>
                </div>
                <ActionForm action={updateAdProduct} className="grid grid-cols-1 gap-3">
                  <input type="hidden" name="id" value={a.id} />
                  <Field label="Nome">
                    <Input name="name" defaultValue={a.name} required />
                  </Field>
                  <Field label="Descrição (vista pelo lojista)">
                    <Textarea name="description" rows={2} className="min-h-16" defaultValue={a.description} />
                  </Field>
                  <div className="grid grid-cols-2 items-start gap-3">
                    <Field label="Preço por dia (R$)">
                      <Input name="pricePerDay" inputMode="decimal" defaultValue={centsToInput(a.pricePerDay)} required />
                    </Field>
                    <Field
                      label="Vagas por cidade"
                      hint={[a.type === "CATEGORY_TOP" && "Em cada categoria.", AD_SHOWN[a.type] && `O app mostra até ${AD_SHOWN[a.type]}.`].filter(Boolean).join(" ")}
                    >
                      <Input name="maxActive" type="number" min={1} max={AD_SHOWN[a.type] ?? 50} defaultValue={a.maxActive} required />
                    </Field>
                  </div>
                  <Switch name="active" label="À venda" description="Desligado: lojistas não conseguem comprar este espaço. O que já foi pago continua no ar." defaultChecked={a.active} />
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[12px] text-fg-3">
                      7 dias = <b className="text-fg-2">{money(a.pricePerDay * 7)}</b> · 30 dias = <b className="text-fg-2">{money(a.pricePerDay * 30)}</b>
                    </span>
                    <ConfirmSubmit variant="secondary">Salvar</ConfirmSubmit>
                  </div>
                </ActionForm>
              </CardBody>
            </Card>
          ))}
        </div>
      </section>

      {/* Histórico */}
      <section>
        <SectionTitle action={<span className="text-[12.5px] text-fg-3">últimos 40</span>}>Histórico</SectionTitle>
        <Card className="overflow-hidden">
          {b.history.length === 0 ? (
            <CardBody>
              <EmptyState icon={<Megaphone />} title="Sem histórico" />
            </CardBody>
          ) : (
            <Table className="pt-4">
              <thead>
                <tr>
                  <th>Destaque</th>
                  <th>Espaço</th>
                  <th>Período</th>
                  <th>Status</th>
                  <th className="text-right">CTR</th>
                  <th className="text-right">Valor</th>
                </tr>
              </thead>
              <tbody>
                {b.history.slice(0, 40).map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="grid grid-cols-1 min-w-[180px] leading-tight">
                        <b className="truncate font-medium">{p.title}</b>
                        <span className="truncate text-[12px] text-fg-3">
                          {p.store.name}
                          {p.rejectReason ? ` · “${p.rejectReason}”` : ""}
                        </span>
                      </div>
                    </td>
                    <td className="whitespace-nowrap text-fg-2">{AD_TYPE_LABEL[p.adProduct.type as AdType] ?? p.adProduct.name}</td>
                    <td className="whitespace-nowrap text-[12.5px] text-fg-2">
                      {date(p.startsAt, { day: "2-digit", month: "short" })} → {date(lastDay(p.endsAt), { day: "2-digit", month: "short", year: "2-digit" })}
                    </td>
                    <td>
                      <StatusBadge status={p.state} label={PROMO_STATE_LABEL[p.state]} />
                    </td>
                    <td className="text-right tabular-nums text-fg-2">{p.impressions ? percent(ctr(p.clicks, p.impressions)) : "—"}</td>
                    <td className="text-right font-semibold tabular-nums">{money(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </Card>
      </section>
    </div>
  );
}
