import type { Metadata } from "next";
import { Search, Users } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { EmptyState, PageHeader, Table } from "@/components/ui/misc";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { ActionButton, ActionForm, ConfirmSubmit } from "@/components/admin/action-form";
import { qs, sp } from "@/components/admin/bits";
import { requireAdmin } from "@/lib/auth";
import { listUsers } from "@/lib/queries/admin";
import { ROLES, type Role } from "@/lib/constants";
import { date } from "@/lib/format";
import { initials } from "@/lib/utils";
import { setUserActive, setUserRole } from "./actions";

export const metadata: Metadata = { title: "Usuários" };

const ROLE_LABEL: Record<Role, string> = { CUSTOMER: "Consumidor", MERCHANT: "Empresário", ADMIN: "Admin" };
const ROLE_TONE: Record<Role, BadgeTone> = { CUSTOMER: "neutral", MERCHANT: "amber", ADMIN: "lavender" };

export default async function UsersPage({ searchParams }: PageProps<"/admin/usuarios">) {
  const params = await searchParams;
  const me = await requireAdmin();
  const f = { q: sp(params.q), papel: sp(params.papel), status: sp(params.status) };
  const { users, roles } = await listUsers(f);
  const total = Object.values(roles).reduce((a, b) => a + b, 0);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader eyebrow="Operação" title="Usuários" description="Quem usa o RinoShop: consumidores, empresários e administradores." />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          className="bg-card shadow-mat ring-[.5px] ring-line-2"
          items={[
            { label: "Todos", count: total, href: `/admin/usuarios${qs({ ...f, papel: undefined })}`, active: !f.papel },
            ...ROLES.map((r) => ({ label: ROLE_LABEL[r], count: roles[r] ?? 0, href: `/admin/usuarios${qs({ ...f, papel: r })}`, active: f.papel === r })),
          ]}
        />
        <form method="get" className="flex w-full gap-2 sm:w-auto">
          {f.papel && <input type="hidden" name="papel" value={f.papel} />}
          <Input name="q" defaultValue={f.q} placeholder="Nome ou e-mail…" className="h-10 sm:!w-64" />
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
          <Table className="pt-4">
            <thead>
              <tr>
                <th>Usuário</th>
                <th>Papel</th>
                <th>Atividade</th>
                <th>Cadastro</th>
                <th>Situação</th>
                <th className="text-right">Ações</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const self = u.id === me.id;
                return (
                  <tr key={u.id} className={u.active ? undefined : "opacity-60"}>
                    <td>
                      <div className="flex min-w-[220px] items-center gap-3">
                        <span className="grid grid-cols-1 size-9 shrink-0 place-items-center rounded-full bg-sunken font-display text-[13px] font-bold shadow-hi">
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
                    <td className="min-w-[250px]">
                      {self ? (
                        <Badge tone={ROLE_TONE[u.role as Role]}>{ROLE_LABEL[u.role as Role] ?? u.role}</Badge>
                      ) : (
                        <ActionForm action={setUserRole} className="flex flex-wrap items-center gap-1.5" messageClassName="mt-0 w-full [&_p]:px-2.5 [&_p]:py-1 [&_p]:text-[11.5px]">
                          <input type="hidden" name="id" value={u.id} />
                          <Select name="role" defaultValue={u.role} className="h-8 !w-[130px] rounded-full px-3 text-[12.5px]" aria-label="Papel">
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
                    <td className="whitespace-nowrap text-[12.5px] text-fg-2">
                      {u._count.stores > 0 && <span className="mr-2">{u._count.stores} loja(s)</span>}
                      <span className="text-fg-3">
                        {u._count.reviews} aval. · {u._count.favorites} fav.
                      </span>
                    </td>
                    <td className="whitespace-nowrap text-[12.5px] text-fg-3">{date(u.createdAt)}</td>
                    <td>{u.active ? <Badge tone="mint">Ativo</Badge> : <Badge tone="danger">Inativo</Badge>}</td>
                    <td className="text-right">
                      {self ? (
                        <span className="text-[12px] text-fg-3">—</span>
                      ) : u.active ? (
                        <ActionButton action={setUserActive} fields={{ id: u.id, active: "false" }} variant="ghost" confirm="Desativar conta?" confirmLabel="Desativar">
                          Desativar
                        </ActionButton>
                      ) : (
                        <ActionButton action={setUserActive} fields={{ id: u.id, active: "true" }} variant="secondary">
                          Reativar
                        </ActionButton>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        )}
      </Card>
      {users.length >= 200 && <p className="text-center text-[12.5px] text-fg-3">Mostrando os 200 mais recentes — refine a busca.</p>}
    </div>
  );
}
