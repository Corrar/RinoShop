import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { ArrowUp, Plus } from "lucide-react";
import { StoreLogo } from "@/components/brand/store-visuals";
import { Emoji } from "@/components/brand/emoji";
import { CashflowChart, ChartLegend } from "@/components/admin/charts";
import { TeamChips } from "@/components/admin/team-chips";
import { Attach, ChipBar, Composer, Feed, Line, Msg, Pill, Pills, SPEAKERS } from "@/components/admin/chat";
import { profitDetail, sp } from "@/components/admin/bits";
import { periodName, plural, refundLine, waitingCount } from "@/components/admin/texts";
import { PALETTE } from "@/components/painel/ui";
import { getAdminBadges, getOverview } from "@/lib/queries/admin";
import { requireAdmin } from "@/lib/auth";
import { PERIOD_KEYS, PERIOD_LABEL } from "@/lib/finance";
import { AD_TYPE_LABEL, type AdType } from "@/lib/constants";
import { money, percent } from "@/lib/format";
import { cn } from "@/lib/utils";

// página do mesmo segmento do layout: o template do admin não se aplica a ela
export const metadata: Metadata = { title: { absolute: "Caixa · Admin Vitraa" } };

const TEAM = SPEAKERS;
const CHIPS = ["caixa", "lojas", "destaques", "financeiro", "analista"] as const;

/**
 * Caixa do Vitraa no jeito de uma sala do time: chips do time no topo, uma
 * conversa centralizada em balões cinza (nome colorido em cima, avatar ao lado),
 * os números contados em frases curtas, "anexos" claros com botões discretos
 * dentro dos balões e a busca de lojas fixa embaixo, como a caixa de mensagem.
 */
export default async function AdminCashPage({ searchParams }: PageProps<"/admin">) {
  const params = await searchParams;
  const [o, { openReports }, user] = await Promise.all([getOverview(sp(params.periodo)), getAdminBadges(), requireAdmin()]);
  const { summary: s, kpis, period } = o;
  const when = periodIn(period.key);
  const firstName = user.name.split(" ")[0];

  const source = (k: string) => o.bySource.find((b) => b.key === k) ?? { count: 0, amount: 0, share: 0 };
  const origins = [
    { label: "destaques e anúncios", b: source("AD") },
    { label: "assinaturas", b: source("SUBSCRIPTION") },
    { label: "receitas avulsas", b: source("OTHER") },
  ].sort((a, b) => b.b.amount - a.b.amount);
  const topType = [...o.byAdType].sort((a, b) => b.amount - a.amount)[0];
  const topStore = o.topStores[0];
  const hasSeries = o.series.some((p) => p.revenue > 0 || p.expenses > 0);
  const stores = o.health.stores;
  const users = o.health.users;
  const waiting = waitingCount({ stores: o.pendingStoreCount, promos: o.pendingPromoCount, receivables: o.receivable.count, reports: openReports });

  return (
    <div className="mx-auto grid w-full max-w-[760px] grid-cols-[minmax(0,1fr)]">
      <h1 className="sr-only">Caixa do Vitraa</h1>
      {/* o time, como os chips no topo da sala */}
      <ChipBar label="Assuntos do caixa">
        <TeamChips
          items={CHIPS.map((k) => ({ id: k, label: TEAM[k].name, icon: <Emoji char={TEAM[k].emoji} eager className="text-[19px]" /> }))}
        />
      </ChipBar>

      <Feed>
        <Msg who={TEAM.rino} d={0}>
          <p>
            <b className="font-semibold">Oi, {firstName}.</b> Aqui vai o resumo {periodName(period.key)}.{" "}
            {waiting > 0 ? `Tem ${plural(waiting, "coisa", "coisas")} esperando você aqui embaixo.` : "Nada esperando você por enquanto."}
          </p>
          <nav aria-label="Período" className="mt-3 flex flex-wrap gap-x-1.5 gap-y-4">
            {PERIOD_KEYS.map((k) => {
              const active = period.key === k;
              return (
                <Link
                  key={k}
                  href={k === "mes" ? "/admin" : `/admin?periodo=${k}`}
                  scroll={false}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "hit-y relative inline-flex h-7 items-center rounded-full px-3 text-[12.5px] font-semibold transition-colors",
                    active ? "bg-card text-ink ring-[1.5px] ring-ink" : "bg-black/[.06] text-ink hover:bg-black/[.1]",
                  )}
                >
                  {PERIOD_LABEL[k]}
                </Link>
              );
            })}
          </nav>
        </Msg>

        <Msg id="caixa" who={TEAM.caixa} d={1}>
          {s.gross > 0 || s.expenses > 0 ? (
            <p>
              <b className="font-semibold">
                {s.profit >= 0 ? "Lucro" : "Prejuízo"} de {money(Math.abs(s.profit))} {when}.
              </b>{" "}
              {profitDetail(s.margin, kpis.profit.change, period.compareLabel)}
            </p>
          ) : (
            <p>
              <b className="font-semibold">Nada entrou {when} ainda.</b> Quando a primeira loja comprar um destaque, o lucro aparece aqui.
            </p>
          )}
          <Attach>
            <Line label="Receita bruta" hint={plural(s.paidCount, "pagamento", "pagamentos")} value={money(s.gross)} />
            <Line label="Taxas de gateway" value={`− ${money(s.fees)}`} />
            <Line label="Despesas" value={`− ${money(s.expenses)}`} />
            <div className="my-1.5 border-t border-black/[.07]" />
            <Line label="Lucro líquido" value={money(s.profit)} strong />
          </Attach>
          <Pills>
            <Pill href="/admin/financeiro">Transações</Pill>
            <Pill href="/admin/financeiro?tab=despesas">Despesas</Pill>
          </Pills>
        </Msg>

        <Msg id="lojas" who={TEAM.lojas} d={2}>
          <p>
            {o.pendingStoreCount > 0 ? (
              <>
                <b className="font-semibold">{plural(o.pendingStoreCount, "loja esperando", "lojas esperando")} aprovação:</b>{" "}
                {o.pendingStores.map((p) => p.name).join(", ")}.
              </>
            ) : (
              <b className="font-semibold">Nenhuma loja na fila de aprovação.</b>
            )}{" "}
            {plural(stores.ACTIVE ?? 0, "loja no ar", "lojas no ar")}
            {(stores.SUSPENDED ?? 0) > 0 ? `, ${plural(stores.SUSPENDED ?? 0, "suspensa", "suspensas")}` : ""} e{" "}
            {plural(o.health.newStores, "nova", "novas")} {when}.
          </p>
          {openReports > 0 && (
            <p className="mt-2">
              <b className="font-semibold">{plural(openReports, "denúncia ou foto", "denúncias ou fotos")}</b> para conferir.
            </p>
          )}
          <p className="mt-2 text-fg-2">
            Na plataforma: {plural(users.CUSTOMER ?? 0, "consumidor", "consumidores")}, {plural(users.MERCHANT ?? 0, "empresário", "empresários")} e{" "}
            {plural(users.ADMIN ?? 0, "administrador", "administradores")}. {plural(o.health.newUsers, "cadastro novo", "cadastros novos")} {when}.
          </p>
          <Pills>
            {o.pendingStoreCount > 0 && (
              <Pill primary href={o.pendingStoreCount === 1 && o.pendingStores[0] ? `/admin/lojas/${o.pendingStores[0].id}` : "/admin/lojas?status=PENDING"}>
                Revisar
              </Pill>
            )}
            {openReports > 0 && (
              <Pill primary href="/admin/denuncias">
                Ver denúncias
              </Pill>
            )}
            <Pill href="/admin/lojas">Ver lojas</Pill>
            <Pill href="/admin/usuarios">Usuários</Pill>
          </Pills>
        </Msg>

        <Msg id="destaques" who={TEAM.destaques} d={3}>
          <p>
            {o.pendingPromoCount > 0 ? (
              <>
                <b className="font-semibold">{plural(o.pendingPromoCount, "destaque para analisar", "destaques para analisar")}:</b>{" "}
                {o.pendingPromos.map((p) => `${p.store.name} (${money(p.amount)})`).join(", ")}.
              </>
            ) : (
              <b className="font-semibold">Nenhum destaque esperando análise.</b>
            )}{" "}
            {plural(o.health.live, "destaque", "destaques")} no ar agora.{o.health.live > 0 && " As barras mostram o lugar mais cheio de cada espaço."}
          </p>
          {o.health.slots.length > 0 && (
            <Attach>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
                {o.health.slots.map((sl, i) => (
                  <div key={sl.id}>
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-ink">
                        {sl.name}
                        {sl.place && <span className="text-fg-2"> · {sl.place}</span>}
                      </span>
                      <span className="shrink-0 tabular-nums text-fg-2">
                        {sl.used} de {sl.max}
                      </span>
                    </div>
                    <div className="mt-1 h-[4px] overflow-hidden rounded-full bg-black/[.07]">
                      <div
                        className={cn("grow-x h-full rounded-full", sl.occupancy >= 1 ? "bg-coral" : "bg-ink")}
                        style={{ width: `${Math.max(sl.occupancy * 100, sl.occupancy > 0 ? 3 : 0)}%`, "--d": i } as CSSProperties}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </Attach>
          )}
          <Pills>
            {o.pendingPromoCount > 0 && (
              <Pill primary href="/admin/destaques">
                Analisar
              </Pill>
            )}
            <Pill href="/admin/destaques">Gerenciar vagas</Pill>
          </Pills>
        </Msg>

        <Msg id="financeiro" who={TEAM.financeiro} d={4}>
          <p>
            {o.receivable.count > 0 ? (
              <>
                <b className="font-semibold">{money(o.receivable.amount)} a receber</b> em{" "}
                {plural(o.receivable.count, "pagamento pendente", "pagamentos pendentes")}.
              </>
            ) : (
              <b className="font-semibold">Nada pendente para receber.</b>
            )}{" "}
            {refundLine(s, when)}{" "}
            {o.mrr > 0
              ? `MRR de ${money(o.mrr)}, com ${plural(o.paidSubs, "assinatura paga", "assinaturas pagas")}.`
              : "A cobrança dos planos ainda é gratuita."}
            {s.avgAdTicket != null && ` Ticket médio de ${money(s.avgAdTicket)} por destaque.`}
          </p>
          <Pills>
            {o.receivable.count > 0 && (
              <Pill primary href="/admin/financeiro?status=PENDING&periodo=tudo">
                Ver pendentes
              </Pill>
            )}
            <Pill href="/admin/planos">Planos</Pill>
          </Pills>
        </Msg>

        <Msg id="analista" who={TEAM.analista} d={5}>
          {s.gross > 0 ? (
            <p>
              <b className="font-semibold">
                {percent(origins[0].b.share)} da receita veio de {origins[0].label}.
              </b>
              {topType &&
                topType.amount > 0 &&
                ` O que mais vende é ${(AD_TYPE_LABEL[topType.key as AdType] ?? topType.key).toLowerCase()}, com ${percent(topType.share)} dos destaques.`}
              {topStore && ` Quem mais investiu foi ${topStore.store?.name ?? "uma loja removida"}: ${money(topStore.amount)}.`}
            </p>
          ) : (
            <p>
              <b className="font-semibold">Ainda sem vendas para analisar {when}.</b> Assim que entrar receita, eu conto de onde ela veio e quem mais
              investiu.
            </p>
          )}
          {o.topStores.length > 0 && (
            <Attach>
              <ol className="-mx-1 grid">
                {o.topStores.map((t, i) => (
                  <li key={t.key}>
                    <Link
                      href={`/admin/lojas/${t.key}`}
                      className="group grid grid-cols-[14px_auto_minmax(0,1fr)_auto] items-center gap-2.5 rounded-[10px] px-1 py-1.5 transition-colors hover:bg-black/[.04]"
                    >
                      <span className="text-[12.5px] tabular-nums text-fg-2">{i + 1}</span>
                      <StoreLogo name={t.store?.name ?? "?"} logoUrl={t.store?.logoUrl} color={t.store?.brandColor} size={26} />
                      <span className="truncate font-medium text-ink group-hover:underline">{t.store?.name ?? "Loja removida"}</span>
                      <span className="tabular-nums text-ink">
                        {money(t.amount)} <span className="hidden text-fg-2 sm:inline">· {percent(t.share)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </Attach>
          )}
        </Msg>

        {/* o gráfico chega como um anexo da conversa, sem avatar repetido */}
        <li className="rise grid grid-cols-[28px_minmax(0,1fr)] gap-x-2.5 sm:grid-cols-[34px_minmax(0,1fr)] sm:gap-x-3.5" style={{ "--d": 6 } as CSSProperties}>
          <div className="col-start-2 -mt-3 rounded-[18px] bg-sunken p-3 sm:-mt-4 sm:max-w-[620px] sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-1">
              <p className="text-[14px] text-ink">
                <b className="font-semibold">Receita × despesas</b> <span className="text-fg-2">· últimos 12 meses</span>
              </p>
              <ChartLegend
                items={[
                  { label: "Receita", color: PALETTE.mint },
                  { label: "Despesas", color: PALETTE.coral },
                  { label: "Lucro", color: PALETTE.amber, line: true },
                ]}
              />
            </div>
            <div className="mt-3 rounded-[14px] bg-card p-2 sm:p-3">
              {hasSeries ? (
                <CashflowChart data={o.series} />
              ) : (
                <p className="px-3 py-10 text-center text-[13.5px] text-fg-2">Sem movimento ainda. O gráfico aparece com a primeira receita ou despesa.</p>
              )}
            </div>
          </div>
        </li>
      </Feed>

      {/* a "caixa de mensagem": busca de lojas (fixa embaixo no computador; no celular fica no fim, longe das abas) */}
      <Composer action="/admin/lojas" role="search">
        <Link
          href="/admin/lojas/nova"
          title="Cadastrar loja"
          aria-label="Cadastrar loja"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-fg-2 transition-colors hover:text-ink"
        >
          <Plus className="size-[18px]" strokeWidth={2.2} />
        </Link>
        <input
          name="q"
          type="search"
          aria-label="Buscar loja"
          placeholder="Buscar uma loja pelo nome"
          className="h-full min-w-0 flex-1 bg-transparent px-1 text-[15px] text-ink outline-none placeholder:text-fg-3"
        />
        <span className="hidden h-8 shrink-0 items-center gap-1.5 rounded-full bg-sunken pl-1.5 pr-3 text-[12.5px] font-semibold text-ink sm:inline-flex">
          <Emoji char="🏪" className="text-[16px]" />
          Em Lojas
        </span>
        <button
          type="submit"
          aria-label="Buscar"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-ink text-on-ink transition-colors hover:bg-ink/90"
        >
          <ArrowUp className="size-[18px]" strokeWidth={2.4} />
        </button>
      </Composer>
    </div>
  );
}

function periodIn(key: string) {
  if (key === "mes") return "neste mês";
  if (key === "30d") return "em 30 dias";
  if (key === "90d") return "em 90 dias";
  if (key === "12m") return "em 12 meses";
  return "desde o início";
}
