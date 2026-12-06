import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, ChevronRight, Filter, Store } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState, PageHeader, Table } from "@/components/ui/misc";
import { Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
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
import { approveStore } from "./actions";

export const metadata: Metadata = { title: "Lojas" };

export default async function StoresPage({ searchParams }: PageProps<"/admin/lojas">) {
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

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        eyebrow="Operação"
        title="Lojas"
        description="Aprove novos cadastros, suspenda quem descumprir as regras e acompanhe quanto cada loja movimenta."
      />

      <Segmented
        className="justify-self-start bg-card shadow-mat ring-[.5px] ring-line-2"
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
          <form method="get" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1.6fr_1fr_1fr_1fr_auto]">
            {f.status && <input type="hidden" name="status" value={f.status} />}
            <Input name="q" defaultValue={f.q} placeholder="Buscar por nome, dono ou e-mail…" className="sm:col-span-2 lg:col-span-1" />
            <Select name="categoria" defaultValue={f.categoria ?? ""} aria-label="Categoria">
              <option value="">Categoria</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            <Select name="verificada" defaultValue={f.verificada ?? ""} aria-label="Verificada">
              <option value="">Verificação</option>
              <option value="1">Só verificadas</option>
              <option value="0">Não verificadas</option>
            </Select>
            <Select name="plano" defaultValue={f.plano ?? ""} aria-label="Plano">
              <option value="">Plano</option>
              {plans.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              <option value="none">Sem assinatura</option>
            </Select>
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
          <Table className="pt-4">
            <thead>
              <tr>
                <th>Loja</th>
                <th>Categoria</th>
                <th>Status</th>
                <th>Plano</th>
                <th className="text-right">Visitas 30d</th>
                <th className="text-right">Receita gerada</th>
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
                        <b className="flex items-center gap-1 truncate font-semibold">
                          {s.name}
                          {s.verified && <BadgeCheck className="size-3.5 shrink-0 text-sky" aria-label="Verificada" />}
                        </b>
                        <small className="truncate text-[12px] text-fg-3">{s.owner.email}</small>
                      </span>
                    </Link>
                  </td>
                  <td className="whitespace-nowrap text-fg-2">{s.category.name}</td>
                  <td>
                    <StatusBadge status={s.status} label={STORE_STATUS_LABEL[s.status as StoreStatus] ?? s.status} />
                  </td>
                  <td>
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
                  <td className="text-right tabular-nums">{number(s.views30)}</td>
                  <td className="text-right font-semibold tabular-nums">{s.revenue ? money(s.revenue) : <span className="font-normal text-fg-3">—</span>}</td>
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
        )}
      </Card>
    </div>
  );
}
