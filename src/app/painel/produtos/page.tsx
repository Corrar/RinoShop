/* eslint-disable @next/next/no-img-element */
import type { Metadata } from "next";
import Link from "next/link";
import { Eye, EyeOff, ImageOff, Package, Pencil, Plus, Star } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { money } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/painel/confirm-button";
import { LimitMeter, SavedToast } from "@/components/painel/limit-meter";
import { toggleProductAvailable } from "./actions";

export const metadata: Metadata = { title: "Produtos" };

const SAVED: Record<string, string> = {
  novo: "Produto cadastrado! Ele já aparece na sua página.",
  editado: "Produto atualizado.",
  removido: "Produto excluído.",
};

export default async function ProdutosPage({ searchParams }: PageProps<"/painel/produtos">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const [products, limits] = await Promise.all([
    db.product.findMany({
      where: { storeId: store.id },
      orderBy: [{ section: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    }),
    getStoreLimits(store.id),
  ]);
  const reached = limits.maxProducts != null && products.length >= limits.maxProducts;

  const sections = new Map<string, typeof products>();
  for (const p of products) {
    const list = sections.get(p.section) ?? [];
    list.push(p);
    sections.set(p.section, list);
  }
  const unavailable = products.filter((p) => !p.available).length;

  return (
    <div className="grid gap-6">
      <PageHeader
        eyebrow="Catálogo" emoji="🛍️"
        title="Produtos e serviços"
        description="O que você vende, com preço e foto. Organize por seções — como num cardápio."
        actions={
          reached ? (
            <ButtonLink href="/painel/plano" variant="coral">
              Aumentar limite
            </ButtonLink>
          ) : (
            <ButtonLink href="/painel/produtos/novo" size="lg">
              <Plus className="size-4" /> Novo produto
            </ButtonLink>
          )
        }
      />
      <SavedToast message={SAVED[String(sp.salvo)]} />
      <LimitMeter used={products.length} max={limits.maxProducts} noun="produtos" />

      {products.length === 0 ? (
        <EmptyState
          icon={<Package />}
          title="Nenhum produto ainda"
          description="Cadastre seus produtos mais vendidos com foto e preço. Lojas com produtos recebem bem mais contatos."
          action={
            <ButtonLink href="/painel/produtos/novo" size="lg">
              <Plus className="size-4" /> Cadastrar o primeiro
            </ButtonLink>
          }
        />
      ) : (
        <>
          <p className="text-[13px] text-fg-3">
            {products.length} {products.length === 1 ? "produto" : "produtos"} em {sections.size}{" "}
            {sections.size === 1 ? "seção" : "seções"}
            {unavailable > 0 && ` · ${unavailable} indisponíve${unavailable === 1 ? "l" : "is"}`}
          </p>
          {[...sections.entries()].map(([section, items]) => (
            <section key={section} className="grid gap-3">
              <h2 className="flex items-center gap-2 text-[17px] font-semibold tracking-[-0.01em] text-ink">
                {section}
                <span className="rounded-full bg-white px-2 py-px text-xs font-semibold text-fg-2 ring-1 ring-line tabular-nums">
                  {items.length}
                </span>
              </h2>
              <ul className="grid gap-2 md:grid-cols-2">
                {items.map((p) => (
                  <li
                    key={p.id}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl border border-line bg-white p-3 transition-shadow hover:shadow-mat",
                    )}
                  >
                    <Link
                      href={`/painel/produtos/${p.id}`}
                      className={cn(
                        "grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-sunken text-fg-3",
                        !p.available && "opacity-50 grayscale",
                      )}
                    >
                      {p.imageUrl ? (
                        <img src={p.imageUrl} alt="" className="size-full object-cover" />
                      ) : (
                        <ImageOff className="size-4" />
                      )}
                    </Link>
                    <Link href={`/painel/produtos/${p.id}`} className="min-w-0 flex-1">
                      <p className={cn("flex items-center gap-1.5 truncate text-[14.5px] font-semibold", p.available ? "text-ink" : "text-fg-2")}>
                        {p.featured && <Star className="size-3.5 shrink-0 fill-amber text-amber" />}
                        <span className="truncate">{p.name}</span>
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-baseline gap-1.5 text-[13px]">
                        {p.promoPrice != null ? (
                          <>
                            <b className="font-semibold text-[#2e7d4f]">{money(p.promoPrice)}</b>
                            <s className="text-xs text-fg-3">{money(p.price)}</s>
                          </>
                        ) : (
                          <b className="font-semibold text-fg">{money(p.price)}</b>
                        )}
                        {!p.available && <Badge tone="danger">Esgotado</Badge>}
                        {p.available && <span className="text-xs text-fg-3 sm:hidden">· à venda</span>}
                      </p>
                    </Link>
                    <div className="flex shrink-0 items-center">
                      <ActionButton
                        action={toggleProductAvailable.bind(null, p.id)}
                        variant="outline"
                        size="sm"
                        className="px-3"
                        title={p.available ? "Marcar como esgotado" : "Marcar como disponível"}
                      >
                        {p.available ? <Eye className="size-3.5 text-mint" /> : <EyeOff className="size-3.5" />}
                        <span className="hidden sm:inline">{p.available ? "À venda" : "Esgotado"}</span>
                      </ActionButton>
                      <ButtonLink href={`/painel/produtos/${p.id}`} variant="ghost" size="icon" aria-label="Editar">
                        <Pencil className="size-4" />
                      </ButtonLink>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}
