import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDown, ArrowUp, Eye, EyeOff, Pencil } from "lucide-react";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Select } from "@/components/ui/field";
import { CategoryIcon } from "@/components/brand/category-icon";
import { ActionButton, ActionForm, ConfirmSubmit } from "@/components/admin/action-form";
import { EditCard } from "@/components/admin/edit-card";
import { CategoryForm } from "@/components/admin/category-form";
import { sp } from "@/components/admin/bits";
import { plural } from "@/components/admin/texts";
import { listCategories } from "@/lib/queries/admin";
import { visibleStoresByCategory } from "@/lib/queries/admin-categories";
import { cn, readableOn, splitTags } from "@/lib/utils";
import { deleteCategory, moveCategory, saveCategory, setCategoryActive } from "./actions";
import { requireAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Categorias" };

export default async function CategoriesPage({ searchParams }: PageProps<"/admin/categorias">) {
  // o layout não roda em navegação de cliente (RSC só do segmento): cada página checa o papel
  await requireAdmin();
  const params = await searchParams;
  const [cats, visible] = await Promise.all([listCategories(), visibleStoresByCategory()]);
  const editing = cats.find((c) => c.id === sp(params.edit)) ?? null;
  // só a principal: a loja com duas categorias conta uma vez
  const totalStores = cats.reduce((a, c) => a + c.shops.main, 0);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        eyebrow="Operação"
        emoji="🗂️" title="Categorias"
        description="Organize o cardápio da cidade: ícone, cor, ordem no app e os sinônimos que a busca inteligente usa para achar cada categoria."
        actions={<Badge>{cats.length} categorias · {plural(totalStores, "loja", "lojas")}</Badge>}
      />

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_400px]">
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {cats.map((c, i) => {
              const kws = splitTags(c.keywords);
              const shops = c.shops.main + c.shops.second;
              const live = visible.get(c.id) ?? 0;
              const lost = c.shops.second > 0 ? ` ${plural(c.shops.second, "loja perde", "lojas perdem")} a segunda categoria.` : "";
              return (
                <li key={c.id} className={cn("grid gap-3 p-4 sm:px-5", editing?.id === c.id && "bg-hover", !c.active && "opacity-60")}>
                  {/* flex-wrap: a pergunta do "Ocultar" desce para a linha de baixo em vez de espremer o nome */}
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex flex-col">
                      <ActionButton action={moveCategory} fields={{ id: c.id, dir: "up" }} variant="ghost" size="icon" className="[&_button]:h-8 [&_button]:w-9 [&_button]:p-0" disabled={i === 0} inlineMessage={false}>
                        <ArrowUp className="size-3.5" />
                        <span className="sr-only">Subir</span>
                      </ActionButton>
                      <ActionButton action={moveCategory} fields={{ id: c.id, dir: "down" }} variant="ghost" size="icon" className="[&_button]:h-8 [&_button]:w-9 [&_button]:p-0" disabled={i === cats.length - 1} inlineMessage={false}>
                        <ArrowDown className="size-3.5" />
                        <span className="sr-only">Descer</span>
                      </ActionButton>
                    </div>
                    <span className="grid size-11 shrink-0 place-items-center rounded-full" style={{ background: c.color, color: readableOn(c.color) }}>
                      <CategoryIcon name={c.icon} className="size-5" />
                    </span>
                    <div className="min-w-0 grow basis-16 leading-tight">
                      <div className="flex flex-wrap items-center gap-2">
                        <b className="text-[16px] font-semibold text-ink">{c.name}</b>
                        {!c.active && <Badge>Oculta</Badge>}
                      </div>
                      <small className="text-[12px] text-fg-2">/{c.slug} · posição {i + 1}</small>
                    </div>
                    <Link href={`/admin/lojas?categoria=${c.id}`} className="hidden text-right leading-tight sm:block">
                      <b className="text-lg font-bold text-ink tabular-nums">{shops}</b>
                      <small className="block text-[11.5px] text-fg-2">{shops === 1 ? "loja" : "lojas"}</small>
                    </Link>
                    <div className="ml-auto flex items-center gap-1">
                      <Link href={`/admin/categorias?edit=${c.id}`} replace={Boolean(editing)} scroll={false} className="grid size-9 grid-cols-1 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg" aria-label={`Editar ${c.name}`}>
                        <Pencil className="size-3.5" />
                      </Link>
                      <ActionButton
                        action={setCategoryActive}
                        fields={{ id: c.id, active: String(!c.active) }}
                        variant="ghost"
                        size="icon"
                        // só o ícone: os botões da pergunta ficam no tamanho deles
                        className="[&>button]:size-9"
                        inlineMessage={false}
                        confirm={c.active && live > 0 ? `Ocultar ${c.name}? ${plural(live, "loja sai", "lojas saem")} do app.` : undefined}
                        confirmLabel="Ocultar"
                      >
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
                            {c.shops.main > 0
                              ? `Para excluir, mova ${plural(c.shops.main, "loja", "lojas")} para:`
                              : "Lojas já excluídas ainda usam esta categoria. Escolha outra para elas:"}
                          </span>
                          <Select name="moveTo" className="h-9 !w-auto min-w-40 text-[13px]" defaultValue="" required>
                            <option value="" disabled>
                              Escolha…
                            </option>
                            {cats
                              .filter((o) => o.id !== c.id)
                              .map((o) => (
                                // categoria oculta tiraria do app as lojas movidas (o servidor também recusa)
                                <option key={o.id} value={o.id} disabled={!o.active}>
                                  {o.active ? o.name : `${o.name} (oculta)`}
                                </option>
                              ))}
                          </Select>
                          <ConfirmSubmit variant="danger" confirm={`Mover e excluir ${c.name}?${lost}`} confirmLabel="Mover e excluir">
                            Mover e excluir
                          </ConfirmSubmit>
                        </ActionForm>
                      ) : (
                        <ActionButton action={deleteCategory} fields={{ id: c.id }} variant="danger" confirm={`Excluir ${c.name}?${lost}`} confirmLabel="Excluir">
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

        <EditCard editing={editing?.id ?? null}>
          <Card>
            <CardHeader>
              <CardTitle>{editing ? `Editar ${editing.name}` : "Nova categoria"}</CardTitle>
            </CardHeader>
            <CardBody>
              <CategoryForm key={editing?.id ?? "new"} action={saveCategory} category={editing} visibleStores={editing ? (visible.get(editing.id) ?? 0) : 0} />
            </CardBody>
          </Card>
        </EditCard>
      </div>
    </div>
  );
}
