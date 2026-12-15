import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil } from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/field";
import { CategoryIcon } from "@/components/brand/category-icon";
import { ActionButton, ActionForm, ConfirmSubmit } from "@/components/admin/action-form";
import { CategoryForm } from "@/components/admin/category-form";
import { sp } from "@/components/admin/bits";
import { listCategories } from "@/lib/queries/admin";
import { cn, readableOn, splitTags } from "@/lib/utils";
import { deleteCategory, moveCategory, saveCategory, setCategoryActive } from "./actions";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Categorias" };

export default async function CategoriesPage({ searchParams }: PageProps<"/admin/categorias">) {
  // o layout não roda em navegação de cliente (RSC só do segmento): cada página checa o papel
  await requireAdmin();
  const params = await searchParams;
  const cats = await listCategories();
  const editing = cats.find((c) => c.id === sp(params.edit)) ?? null;
  const totalStores = cats.reduce((a, c) => a + c._count.stores, 0);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        eyebrow="Operação"
        emoji="🗂️" title="Categorias"
        description="Organize o cardápio da cidade: ícone, cor, ordem no app e os sinônimos que a busca inteligente usa para achar cada categoria."
        actions={<Badge>{cats.length} categorias · {totalStores} lojas</Badge>}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {cats.map((c, i) => {
              const kws = splitTags(c.keywords);
              return (
                <li key={c.id} className={cn("grid gap-3 p-4 sm:px-5", editing?.id === c.id && "bg-hover", !c.active && "opacity-60")}>
                  <div className="flex items-center gap-3">
                    <div className="flex flex-col">
                      <ActionButton action={moveCategory} fields={{ id: c.id, dir: "up" }} variant="ghost" size="icon" className="[&_button]:size-6 [&_button]:p-0" disabled={i === 0} inlineMessage={false}>
                        <ArrowUp className="size-3.5" />
                        <span className="sr-only">Subir</span>
                      </ActionButton>
                      <ActionButton action={moveCategory} fields={{ id: c.id, dir: "down" }} variant="ghost" size="icon" className="[&_button]:size-6 [&_button]:p-0" disabled={i === cats.length - 1} inlineMessage={false}>
                        <ArrowDown className="size-3.5" />
                        <span className="sr-only">Descer</span>
                      </ActionButton>
                    </div>
                    <span className="grid size-11 shrink-0 place-items-center rounded-full" style={{ background: c.color, color: readableOn(c.color) }}>
                      <CategoryIcon name={c.icon} className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1 leading-tight">
                      <div className="flex flex-wrap items-center gap-2">
                        <b className="text-[16px] font-semibold text-ink">{c.name}</b>
                        {!c.active && <Badge>Oculta</Badge>}
                      </div>
                      <small className="text-[12px] text-fg-2">/{c.slug} · posição {i + 1}</small>
                    </div>
                    <Link href={`/admin/lojas?categoria=${c.id}`} className="hidden text-right leading-tight sm:block">
                      <b className="text-lg font-bold text-ink tabular-nums">{c._count.stores}</b>
                      <small className="block text-[11.5px] text-fg-2">lojas</small>
                    </Link>
                    <div className="flex items-center gap-1">
                      <Link href={`/admin/categorias?edit=${c.id}`} scroll={false} className="grid grid-cols-1 size-8 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg" aria-label="Editar">
                        <Pencil className="size-3.5" />
                      </Link>
                      <ActionButton action={setCategoryActive} fields={{ id: c.id, active: String(!c.active) }} variant="ghost" size="icon" className="[&_button]:size-8" inlineMessage={false}>
                        {c.active ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                        <span className="sr-only">{c.active ? "Ocultar" : "Mostrar"}</span>
                      </ActionButton>
                    </div>
                  </div>
                  {kws.length > 0 && (
                    <div className="flex flex-wrap gap-1 pl-9 sm:pl-[92px]">
                      {kws.slice(0, 10).map((k) => (
                        <span key={k} className="rounded-full border border-line px-2 py-0.5 text-[11.5px] text-fg-2">
                          {k}
                        </span>
                      ))}
                      {kws.length > 10 && <span className="px-1 text-[11.5px] text-fg-3">+{kws.length - 10}</span>}
                    </div>
                  )}
                  {editing?.id === c.id && (
                    <div className="pl-9 sm:pl-[92px]">
                      {c._count.stores > 0 ? (
                        <ActionForm action={deleteCategory} className="flex flex-wrap items-center gap-2 rounded-xl border border-coral/30 bg-coral-soft/50 p-3 text-[12.5px]">
                          <input type="hidden" name="id" value={c.id} />
                          <span className="text-fg-2">
                            Para excluir, mova as {c._count.stores} loja(s) para:
                          </span>
                          <Select name="moveTo" className="h-9 !w-auto min-w-40 text-[13px]" defaultValue="" required>
                            <option value="" disabled>
                              Escolha…
                            </option>
                            {cats
                              .filter((o) => o.id !== c.id)
                              .map((o) => (
                                <option key={o.id} value={o.id}>
                                  {o.name}
                                </option>
                              ))}
                          </Select>
                          <ConfirmSubmit variant="danger" confirm="Mover lojas e excluir?" confirmLabel="Mover e excluir">
                            Mover e excluir
                          </ConfirmSubmit>
                        </ActionForm>
                      ) : (
                        <ActionButton action={deleteCategory} fields={{ id: c.id }} variant="danger" confirm={`Excluir ${c.name}?`} confirmLabel="Excluir">
                          Excluir categoria
                        </ActionButton>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>

        <Card className="h-fit xl:sticky xl:top-6">
          <CardHeader>
            <CardTitle>{editing ? `Editar ${editing.name}` : "Nova categoria"}</CardTitle>
          </CardHeader>
          <CardBody>
            <CategoryForm key={editing?.id ?? "new"} action={saveCategory} category={editing} />
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
