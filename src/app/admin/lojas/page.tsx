import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, ChevronRight, FlaskConical, Filter, Plus, Rocket, Store } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState, PageHeader, Table } from "@/components/ui/misc";
import { Input, Select } from "@/components/ui/field";
import { Button, ButtonLink } from "@/components/ui/button";
import { StoreLogo } from "@/components/brand/store-visuals";
import { ActionButton } from "@/components/admin/action-form";
import { StatusBadge, qs, sp } from "@/components/admin/bits";
import { listStores, type StoreFilters } from "@/lib/queries/admin";
import { db } from "@/lib/db";
import {
  STORE_STATUS,
  STORE_STATUS_LABEL,
  SUBSCRIPTION_STATUS_LABEL,
  type StoreStatus,
  type SubscriptionStatus,
} from "@/lib/constants";
import { date, money, number } from "@/lib/format";
import { approveStore, createTestStore } from "./actions";
import { UnderlineTabs } from "@/components/painel/ui";
import { FilterToggle } from "@/components/admin/filter-toggle";
import { filterItem } from "@/components/admin/bits";
import { cn } from "@/lib/utils";
import { requireAdmin } from "@/lib/auth";
import { pushPublicKey } from "@/lib/push";
import { AdminPushButton } from "@/components/admin/admin-push-button";

export const metadata: Metadata = { title: "Lojas" };

export default async function StoresPage({ searchParams }: PageProps<"/admin/lojas">) {
  // o layout não roda em navegação de cliente (RSC só do segmento): cada página checa o papel
  await requireAdmin();
  const params = await searchParams;
  const f: StoreFilters = {
    q: sp(params.q),
    status: sp(params.status),
    categoria: sp(params.categoria),
    verificada: sp(params.verificada),
    plano: sp(params.plano),
  };
  const [{ stores, statusCounts }, categories, plans] = await Promise.all([
    listStores(f),
    db.category.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    db.plan.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
  ]);
  const total = Object.values(statusCounts).reduce((a, b) => a + b, 0);
  // parecer mais recente do agente para as lojas em análise
  const pendingIds = stores.filter((s) => s.status === "PENDING").map((s) => s.id);
  const [pushKey, checks] = await Promise.all([
    pushPublicKey(),
    pendingIds.length
      ? db.storeVerification.findMany({
          where: { storeId: { in: pendingIds } },
          orderBy: { createdAt: "desc" },
          distinct: ["storeId"],
          select: { storeId: true, status: true, verdict: true },
        })
      : [],
  ]);
  const checkOf = new Map(checks.map((c) => [c.storeId, c]));

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        eyebrow="Operação"
        emoji="🏪" title="Lojas"
        description="Aprove novos cadastros, suspenda quem descumprir as regras e acompanhe quanto cada loja movimenta."
        actions={
          <>
            <AdminPushButton pushKey={pushKey} />
            <ActionButton action={createTestStore} fields={{}} variant="secondary" size="md">
              <FlaskConical className="size-4" /> Loja de teste
            </ActionButton>
            <ButtonLink href="/admin/lojas/ativacao" variant="secondary">
              <Rocket className="size-4" /> Ativação
            </ButtonLink>
            <ButtonLink href="/admin/lojas/nova" variant="coral">
              <Plus className="size-4" /> Cadastrar loja
            </ButtonLink>
          </>
        }
      />

      <UnderlineTabs
        className="-mt-2"
        items={[
          { label: "Todas", count: total, href: `/admin/lojas${qs({ ...f, status: undefined })}`, active: !f.status },
          ...STORE_STATUS.map((s) => ({
            label: STORE_STATUS_LABEL[s],
            count: statusCounts[s] ?? 0,
            href: `/admin/lojas${qs({ ...f, status: s })}`,
            active: f.status === s,
          })),
        ]}
      />

      <Card>
        <CardBody>
          <form method="get" className="group/f grid grid-cols-2 gap-3 lg:grid-cols-[1.6fr_1fr_1fr_1fr_auto]">
            {f.status && <input type="hidden" name="status" value={f.status} />}
            <Input name="q" defaultValue={f.q} placeholder="Buscar por nome, dono ou e-mail…" className="col-span-2 lg:col-span-1" />
            <Select name="categoria" defaultValue={f.categoria ?? ""} aria-label="Categoria" className={cn("col-span-2 lg:col-span-1", filterItem)}>
              <option value="">Categoria</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Select name="verificada" defaultValue={f.verificada ?? ""} aria-label="Verificada" className={filterItem}>
              <option value="">Verificação</option>
              <option value="1">Só verificadas</option>
              <option value="0">Não verificadas</option>
            </Select>
            <Select name="plano" defaultValue={f.plano ?? ""} aria-label="Plano" className={filterItem}>
              <option value="">Plano</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="none">Sem assinatura</option>
            </Select>
            <FilterToggle count={[f.categoria, f.verificada, f.plano].filter(Boolean).length} />
            <Button type="submit">
              <Filter className="size-4" /> Filtrar
            </Button>
          </form>
        </CardBody>
      </Card>

      <Card className="overflow-hidden">
        {stores.length === 0 ? (
          <CardBody>
            <EmptyState icon={<Store />} title="Nenhuma loja encontrada" description="Tente outros filtros." />
          </CardBody>
        ) : (
          <>
          {/* celular: lista em cartões */}
          <ul className="divide-y divide-line sm:hidden">
            {stores.map((s) => (
              <li key={s.id} className="flex items-center gap-3 px-4 py-3.5">
                <Link href={`/admin/lojas/${s.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                  <StoreLogo name={s.name} logoUrl={s.logoUrl} color={s.brandColor} size={44} />
                  <span className="grid grid-cols-[minmax(0,1fr)] min-w-0 flex-1 gap-0.5 leading-tight">
                    <b className="flex min-w-0 items-center gap-1 text-[14px] font-semibold text-ink">
                      <span className="min-w-0 truncate">{s.name}</span>
                      {s.verified && <BadgeCheck className="size-3.5 shrink-0 text-sky" aria-label="Verificada" />}
                      {s.pilotNumber ? (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-ink px-1.5 py-px text-[10.5px] font-semibold text-on-ink" title="Empresa do projeto piloto">
                          piloto {s.pilotNumber}
                        </span>
                      ) : null}
                      {s.isTest ? (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-soft px-1.5 py-px text-[10.5px] font-semibold text-amber-deep" title="Loja de teste: abre pelo link, mas não aparece para os clientes">
                          teste
                        </span>
                      ) : null}
                      {!s.logoUrl && !s.isTest && (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-coral-soft px-1.5 py-px text-[10.5px] font-semibold text-coral" title="Sem logo: aparece só com as iniciais">
                          sem logo
                        </span>
                      )}
                    </b>
                    <small className="truncate text-[12px] text-fg-2">
                      {categoryText(s)} · {s.subscription?.plan.name ?? "Sem plano"}
                    </small>
                    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-fg-3">
                      <StatusBadge status={s.status} label={STORE_STATUS_LABEL[s.status as StoreStatus] ?? s.status} />
                      {s.status === "PENDING" && <AgentChip check={checkOf.get(s.id)} />}
                      <span className="tabular-nums">{number(s.views30)} visitas</span>
                      {s.revenue > 0 && <span className="font-semibold text-ink tabular-nums">{money(s.revenue)}</span>}
                    </span>
                  </span>
                </Link>
                {s.status === "PENDING" ? (
                  <ActionButton action={approveStore} fields={{ id: s.id }} variant="primary">
                    Aprovar
                  </ActionButton>
                ) : (
                  <ChevronRight className="size-4 shrink-0 text-fg-3" />
                )}
              </li>
            ))}
          </ul>
          <Table className="hidden pt-4 sm:block">
            <thead>
              <tr>
                <th>Loja</th>
                {/* colunas secundárias só aparecem quando cabem: a tabela não rola de lado no desktop */}
                <th className="hidden xl:table-cell">Categoria</th>
                <th>Status</th>
                <th className="hidden xl:table-cell">Plano</th>
                <th className="hidden text-right 2xl:table-cell">Visitas 30d</th>
                <th className="hidden text-right xl:table-cell">Receita gerada</th>
                <th>Cadastro</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {stores.map((s) => (
                <tr key={s.id}>
                  <td>
                    <Link href={`/admin/lojas/${s.id}`} className="flex min-w-[220px] items-center gap-3">
                      <StoreLogo name={s.name} logoUrl={s.logoUrl} color={s.brandColor} size={36} />
                      <span className="grid grid-cols-1 min-w-0 leading-tight">
                        <b className="flex min-w-0 items-center gap-1 font-semibold">
                          <span className="truncate">{s.name}</span>
                          {s.verified && <BadgeCheck className="size-3.5 shrink-0 text-sky" aria-label="Verificada" />}
                      {s.pilotNumber ? (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-ink px-1.5 py-px text-[10.5px] font-semibold text-on-ink" title="Empresa do projeto piloto">
                          piloto {s.pilotNumber}
                        </span>
                      ) : null}
                      {s.isTest ? (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-amber-soft px-1.5 py-px text-[10.5px] font-semibold text-amber-deep" title="Loja de teste: abre pelo link, mas não aparece para os clientes">
                          teste
                        </span>
                      ) : null}
                      {!s.logoUrl && !s.isTest && (
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-coral-soft px-1.5 py-px text-[10.5px] font-semibold text-coral" title="Sem logo: aparece só com as iniciais">
                          sem logo
                        </span>
                      )}
                        </b>
                        <small className="truncate text-[12px] text-fg-3">{s.owner.email}</small>
                      </span>
                    </Link>
                  </td>
                  <td className="hidden max-w-[220px] text-fg-2 xl:table-cell">{categoryText(s)}</td>
                  <td>
                    <span className="flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={s.status} label={STORE_STATUS_LABEL[s.status as StoreStatus] ?? s.status} />
                      {s.status === "PENDING" && <AgentChip check={checkOf.get(s.id)} />}
                    </span>
                  </td>
                  <td className="hidden whitespace-nowrap xl:table-cell">
                    {s.subscription ? (
                      <span className="grid grid-cols-1 leading-tight">
                        <span>{s.subscription.plan.name}</span>
                        <small className="text-[11.5px] text-fg-3">
                          {SUBSCRIPTION_STATUS_LABEL[s.subscription.status as SubscriptionStatus] ?? s.subscription.status}
                        </small>
                      </span>
                    ) : (
                      <span className="text-fg-3">—</span>
                    )}
                  </td>
                  <td className="hidden text-right tabular-nums 2xl:table-cell">{number(s.views30)}</td>
                  <td className="hidden text-right font-semibold tabular-nums xl:table-cell">{s.revenue ? money(s.revenue) : <span className="font-normal text-fg-3">—</span>}</td>
                  <td className="whitespace-nowrap text-[12.5px] text-fg-3">{date(s.createdAt)}</td>
                  <td>
                    <div className="flex items-center justify-end gap-1">
                      {s.status === "PENDING" && (
                        <ActionButton action={approveStore} fields={{ id: s.id }} variant="primary">
                          Aprovar
                        </ActionButton>
                      )}
                      <Link href={`/admin/lojas/${s.id}`} className="grid grid-cols-1 size-8 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg" aria-label="Detalhes">
                        <ChevronRight className="size-4" />
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          </>
        )}
      </Card>
    </div>
  );
}

/** O que o agente achou da loja em análise */
function AgentChip({ check }: { check?: { status: string; verdict: string | null } }) {
  if (!check) return null;
  const [text, cls] =
    check.status === "RUNNING"
      ? ["conferindo", "bg-sunken text-fg-2"]
      : check.status === "ERROR" || !check.verdict
        ? ["conferir à mão", "bg-sunken text-fg-2"]
        : check.verdict === "APPROVE"
          ? ["agente ok", "bg-mint-soft text-mint"]
          : check.verdict === "REJECT"
            ? ["suspeita", "bg-coral-soft text-coral"]
            : ["revisar", "bg-amber-soft text-amber-deep"];
  return (
    <span className={cn("whitespace-nowrap rounded-full px-1.5 py-px text-[10.5px] font-semibold", cls)} title="Parecer da verificação automática">
      {text}
    </span>
  );
}

/** "Mercados + Padarias" e o "Outro" que a loja escreveu no cadastro */
function categoryText(s: { category: { name: string }; extraCategory: { name: string } | null; categoryOther: string | null }) {
  return [s.category.name, s.extraCategory?.name].filter(Boolean).join(" + ") + (s.categoryOther ? ` (outro: ${s.categoryOther})` : "");
}
