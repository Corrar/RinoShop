import type { Metadata } from "next";
import { ChevronDown, Search, Users } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState, PageHeader, Table } from "@/components/ui/misc";
import { plural } from "@/components/admin/texts";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { UnderlineTabs } from "@/components/painel/ui";
import { ActionButton, ActionForm, ConfirmSubmit } from "@/components/admin/action-form";
import { qs, sp } from "@/components/admin/bits";
import { requireAdmin } from "@/lib/auth";
import { listUsers } from "@/lib/queries/admin";
import { ROLES, type Role } from "@/lib/constants";
import { date } from "@/lib/format";
import { cn, initials } from "@/lib/utils";
import { isErasedEmail } from "@/lib/account-deletion";
import { eraseUserAccount, setUserActive, setUserRole } from "./actions";
import { accessLinkFor } from "../lojas/nova/actions";
import { AccessLinkButton } from "@/components/admin/access-link-button";

export const metadata: Metadata = { title: "Usuários" };

const ROLE_LABEL: Record<Role, string> = { CUSTOMER: "Consumidor", MERCHANT: "Empresário", ADMIN: "Admin" };
const ROLE_TONE: Record<Role, BadgeTone> = { CUSTOMER: "neutral", MERCHANT: "amber", ADMIN: "lavender" };

/** Pedido de exclusão que chegou ao suporte: apaga a conta pela pessoa (lojista: fecha a loja junto) */
function EraseButton({ id, role, courierDays, compact }: { id: string; role: string; courierDays: number; compact?: boolean }) {
  // rede de motoboys: o outro lado conta com estes dias
  const days = courierDays ? ` ${plural(courierDays, "dia de motoboy marcado será cancelado", "dias de motoboy marcados serão cancelados")}, e o outro lado é avisado.` : "";
  return (
    <ActionButton
      action={eraseUserAccount}
      fields={{ id }}
      variant="ghost"
      confirmVariant="danger"
      confirmLabel="Excluir conta"
      confirm={
        role === "MERCHANT"
          ? `Excluir a conta e fechar a loja? Pedidos em andamento são cancelados, os dados pessoais e o CNPJ/CPF saem e não dá para desfazer. Se a pessoa já comprou, ou se a loja está suspensa ou recusada, fica um código por 12 meses que não mostra os dados.${days}`
          : `Excluir a conta? Os pedidos ficam sem nome, telefone e endereço, e não dá para desfazer. Se a pessoa já comprou, fica um código por 12 meses que não mostra os dados.${days}`
      }
    >
      {compact ? "Excluir" : "Excluir conta"}
    </ActionButton>
  );
}

/** quem tem loja leva a loja junto: ela sai do app na hora (ver visibleStoreWhere) */
const deactivateConfirm = (stores: number) => (stores > 0 ? "Desativar a conta? A loja também sai do app." : "Desativar conta?");

export default async function UsersPage({ searchParams }: PageProps<"/admin/usuarios">) {
  const params = await searchParams;
  const me = await requireAdmin();
  const f = { q: sp(params.q), papel: sp(params.papel), status: sp(params.status) };
  const { users, roles } = await listUsers(f);
  const total = Object.values(roles).reduce((a, b) => a + b, 0);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader eyebrow="Operação" emoji="👥" title="Usuários" description="Quem usa o Vitraa: consumidores, empresários e administradores." />

      <div className="flex flex-wrap items-end justify-between gap-x-3 border-b border-line">
        <UnderlineTabs
          className="border-b-0"
          items={[
            { label: "Todos", count: total, href: `/admin/usuarios${qs({ ...f, papel: undefined })}`, active: !f.papel },
            ...ROLES.map((r) => ({ label: ROLE_LABEL[r], count: roles[r] ?? 0, href: `/admin/usuarios${qs({ ...f, papel: r })}`, active: f.papel === r })),
          ]}
        />
        <form method="get" className="flex w-full min-w-0 gap-2 pb-3 pt-1 sm:w-auto">
          {f.papel && <input type="hidden" name="papel" value={f.papel} />}
          <Input name="q" defaultValue={f.q} placeholder="Nome ou e-mail…" className="h-10 flex-1 sm:!w-64 sm:flex-none" />
          <Select name="status" defaultValue={f.status ?? ""} className="h-10 !w-32 shrink-0" aria-label="Situação">
            <option value="">Todos</option>
            <option value="ativo">Ativos</option>
            <option value="inativo">Inativos</option>
          </Select>
          <Button type="submit" size="icon" aria-label="Buscar">
            <Search className="size-4" />
          </Button>
        </form>
      </div>

      <Card className="overflow-hidden">
        {users.length === 0 ? (
          <CardBody>
            <EmptyState icon={<Users />} title="Ninguém encontrado" />
          </CardBody>
        ) : (
          <>
          {/* celular: cartões; a gestão (papel e situação) abre em "Gerenciar" */}
          <ul className="divide-y divide-line sm:hidden">
            {users.map((u) => {
              const self = u.id === me.id;
              const erased = isErasedEmail(u.email);
              return (
                <li key={u.id} className={cn("px-4 py-3.5", !u.active && "opacity-60")}>
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-sunken text-[13px] font-bold">{initials(u.name)}</span>
                    <div className="grid min-w-0 flex-1 gap-0.5 leading-tight">
                      <b className="truncate text-[14px] font-semibold text-ink">
                        {u.name} {self && <span className="font-normal text-fg-3">(você)</span>}
                      </b>
                      <small className="truncate text-[12px] text-fg-2">{u.email}</small>
                      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11.5px] text-fg-3">
                        <Badge tone={ROLE_TONE[u.role as Role]}>{ROLE_LABEL[u.role as Role] ?? u.role}</Badge>
                        {erased ? <Badge tone="danger">Excluída</Badge> : !u.active && <Badge tone="danger">Inativo</Badge>}
                        <span>
                          {u._count.stores > 0 && `${u._count.stores} loja(s) · `}
                          {u._count.reviews} aval. · {u._count.favorites} fav.
                        </span>
                      </span>
                    </div>
                  </div>
                  {!self && !erased && (
                    <details className="group mt-2.5 rounded-xl border border-line">
                      <summary className="flex cursor-pointer list-none items-center justify-between px-3 py-2 text-[13px] font-medium text-fg-2">
                        Gerenciar
                        <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="grid gap-3 border-t border-line px-3 py-3">
                        <ActionForm action={setUserRole} className="flex flex-wrap items-center gap-1.5 whitespace-nowrap" messageClassName="mt-0 w-full [&_p]:px-2.5 [&_p]:py-1 [&_p]:text-[11.5px]">
                          <input type="hidden" name="id" value={u.id} />
                          <Select name="role" defaultValue={u.role} className="h-9 !w-[150px] rounded-full px-3 text-[13px]" aria-label="Papel">
                            {ROLES.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABEL[r]}
                              </option>
                            ))}
                          </Select>
                          <ConfirmSubmit variant="ghost" size="sm" className="h-9 px-3 text-xs">
                            Salvar papel
                          </ConfirmSubmit>
                        </ActionForm>
                        {u.active && u.role !== "ADMIN" && <AccessLinkButton userId={u.id} action={accessLinkFor} variant="secondary" label="Gerar link de acesso" />}
                        {u.active ? (
                          <ActionButton action={setUserActive} fields={{ id: u.id, active: "false" }} variant="ghost" confirm={deactivateConfirm(u._count.stores)} confirmLabel="Desativar">
                            Desativar conta
                          </ActionButton>
                        ) : (
                          <ActionButton action={setUserActive} fields={{ id: u.id, active: "true" }} variant="secondary">
                            Reativar conta
                          </ActionButton>
                        )}
                        {u.role !== "ADMIN" && <EraseButton id={u.id} role={u.role} courierDays={u.courierDays} />}
                      </div>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
          <Table className="hidden pt-4 sm:block">
            <thead>
              <tr>
                <th>Usuário</th>
                <th>Papel</th>
                <th>Atividade</th>
                <th className="hidden 2xl:table-cell">Cadastro</th>
                <th>Situação</th>
                <th className="text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const self = u.id === me.id;
                const erased = isErasedEmail(u.email);
                return (
                  <tr key={u.id} className={u.active ? undefined : "opacity-60"}>
                    <td>
                      <div className="flex min-w-[200px] items-center gap-3">
                        <span className="grid grid-cols-1 size-9 shrink-0 place-items-center rounded-full bg-sunken text-[13px] font-bold">
                          {initials(u.name)}
                        </span>
                        <span className="grid grid-cols-1 min-w-0 leading-tight">
                          <b className="truncate font-semibold">
                            {u.name} {self && <span className="font-normal text-fg-3">(você)</span>}
                          </b>
                          <small className="truncate text-[12px] text-fg-3">{u.email}</small>
                        </span>
                      </div>
                    </td>
                    <td className="min-w-[236px]">
                      {self || erased ? (
                        <Badge tone={ROLE_TONE[u.role as Role]}>{ROLE_LABEL[u.role as Role] ?? u.role}</Badge>
                      ) : (
                        <ActionForm action={setUserRole} className="flex flex-wrap items-center gap-1.5" messageClassName="mt-0 w-full [&_p]:px-2.5 [&_p]:py-1 [&_p]:text-[11.5px]">
                          <input type="hidden" name="id" value={u.id} />
                          <Select name="role" defaultValue={u.role} className="h-8 !w-[150px] rounded-full px-3 text-[12.5px]" aria-label="Papel">
                            {ROLES.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABEL[r]}
                              </option>
                            ))}
                          </Select>
                          <ConfirmSubmit variant="ghost" size="sm" className="h-8 px-2.5 text-xs">
                            Salvar
                          </ConfirmSubmit>
                        </ActionForm>
                      )}
                    </td>
                    <td className="text-[12.5px] text-fg-2">
                      {u._count.stores > 0 && <span className="mr-2 inline-block whitespace-nowrap">{u._count.stores} loja(s)</span>}
                      <span className="inline-block whitespace-nowrap text-fg-3">
                        {u._count.reviews} aval. · {u._count.favorites} fav.
                      </span>
                    </td>
                    <td className="hidden whitespace-nowrap text-[12.5px] text-fg-3 2xl:table-cell">{date(u.createdAt)}</td>
                    <td>{erased ? <Badge tone="danger">Excluída</Badge> : u.active ? <Badge tone="mint">Ativo</Badge> : <Badge tone="danger">Inativo</Badge>}</td>
                    <td className="text-right">
                      {self || erased ? (
                        <span className="text-[12px] text-fg-3">—</span>
                      ) : u.active ? (
                        <div className="flex flex-wrap justify-end gap-1">
                          {u.role !== "ADMIN" && <AccessLinkButton userId={u.id} action={accessLinkFor} />}
                          <ActionButton action={setUserActive} fields={{ id: u.id, active: "false" }} variant="ghost" confirm={deactivateConfirm(u._count.stores)} confirmLabel="Desativar">
                            Desativar
                          </ActionButton>
                          {u.role !== "ADMIN" && <EraseButton id={u.id} role={u.role} courierDays={u.courierDays} compact />}
                        </div>
                      ) : (
                        <div className="flex flex-wrap justify-end gap-1">
                          <ActionButton action={setUserActive} fields={{ id: u.id, active: "true" }} variant="secondary">
                            Reativar
                          </ActionButton>
                          {u.role !== "ADMIN" && <EraseButton id={u.id} role={u.role} courierDays={u.courierDays} compact />}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
          </>
        )}
      </Card>
      {users.length >= 200 && <p className="text-center text-[12.5px] text-fg-3">Mostrando os 200 mais recentes — refine a busca.</p>}
    </div>
  );
}
