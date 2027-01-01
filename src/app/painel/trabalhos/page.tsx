import type { Metadata } from "next";
import { ArrowDown, ArrowUp, Images, Link2, Pencil, Plus, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { PORTFOLIO_MAX_ITEMS } from "@/lib/portfolio";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { readyMenus, worksFirst } from "@/lib/ready-items";
import { BigHeader, SURFACE } from "@/components/painel/surface";
import { ActionButton } from "@/components/painel/confirm-button";
import { GuideLink } from "@/components/painel/guide-invite";
import { WorksNext } from "@/components/painel/suggested-works";
import { PortfolioShareButton } from "@/components/painel/portfolio-share-button";
import { ButtonLink } from "@/components/ui/button";
import { UploadedImage } from "@/components/ui/uploaded-image";
import { cn } from "@/lib/utils";
import { deletePortfolioItem, movePortfolioItem } from "./actions";
import { portfolioContext, toFormItem } from "./data";

export const metadata: Metadata = { title: "Trabalhos realizados" };

export default async function PortfolioPage() {
  const { store, products, health, isService } = await portfolioContext();
  const rows = await db.portfolioItem.findMany({
    where: { storeId: store.id },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: { product: { select: { name: true } } },
  });
  const items = rows.map((r) => ({ ...toFormItem(r), productName: r.product?.name ?? null }));
  const full = items.length >= PORTFOLIO_MAX_ITEMS;
  const byLink = productPhotoEnabled() && !full;
  // veio do começo da loja (Produtos): salvar um trabalho cai aqui, e o próximo passo vem junto
  const about = { ...store, categorySlug: store.category.slug };
  const starting = products.length === 0 && items.length > 0 && !store.catalogOnRequest && worksFirst(about);
  const name = isService ? "Trabalhos realizados" : "Galeria";

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <BigHeader
        eyebrow="Loja"
        title={name}
        description={
          isService
            ? "Mostre o que você já fez: fotos de trabalhos prontos e o antes e depois. Quem vê o resultado confia mais para chamar."
            : "Fotos do ambiente, da equipe e dos seus produtos em uso. Aparecem na sua página, depois dos produtos."
        }
      >
        {!full && (
          <div className="grid gap-2.5 sm:flex sm:shrink-0">
            {/* sem nenhum trabalho, o convite fica embaixo, junto do primeiro */}
            {byLink && items.length > 0 && (
              <ButtonLink href="/painel/trabalhos/link" variant="outline" size="lg">
                <Link2 className="size-[18px]" />
                Trazer pelo link
              </ButtonLink>
            )}
            <ButtonLink href="/painel/trabalhos/novo" variant="ink" size="lg">
              <Plus className="size-[18px]" />
              Novo trabalho
            </ButtonLink>
          </div>
        )}
      </BigHeader>

      {starting && <WorksNext works={items.length} nextHref={readyMenus(about).first ? "/painel/produtos/comecar" : "/painel/produtos/novo"} />}

      {items.length === 0 ? (
        <section className={cn(SURFACE, "grid justify-items-center gap-3 px-6 py-12 text-center")}>
          <span className="grid size-14 place-items-center rounded-full bg-sunken text-fg-2">
            <Images className="size-6" />
          </span>
          <h2 className="text-[19px] font-semibold tracking-[-0.01em] text-ink">Nenhum trabalho ainda</h2>
          <p className="max-w-md text-[14.5px] leading-snug text-fg-2">
            {isService
              ? health
                ? "Envie fotos do consultório, da equipe e dos equipamentos. Lojas de saúde mostram só a galeria."
                : "Comece pelo seu melhor resultado. Um antes e depois bem tirado vale mais que muita explicação."
              : "Comece pela foto que melhor mostra a sua loja."}
          </p>
          <ButtonLink href="/painel/trabalhos/novo" variant="ink" className="mt-2">
            <Plus />
            Adicionar o primeiro
          </ButtonLink>
          {byLink && (
            <ButtonLink href="/painel/trabalhos/link" variant="secondary">
              <Link2 className="size-[18px]" />
              Trazer pelo link
            </ButtonLink>
          )}
          <GuideLink>Peça ideias ao Assistente</GuideLink>
        </section>
      ) : (
        <section className="grid grid-cols-[minmax(0,1fr)] gap-3">
          <p className="px-1 text-[13.5px] text-fg-2">
            {items.length} de {PORTFOLIO_MAX_ITEMS} trabalhos · a ordem daqui é a ordem da sua página
            {full && ". Você chegou ao limite: apague um para adicionar outro."}
          </p>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
            {items.map((it, i) => {
              const hidden = health && it.kind === "BEFORE_AFTER";
              const cover = it.kind === "BEFORE_AFTER" ? it.images[1] ?? it.images[0] : it.images[0];
              return (
                <li key={it.id} className={cn(SURFACE, "flex flex-wrap items-center gap-3 p-3 sm:flex-nowrap sm:gap-4 sm:p-4")}>
                  <div className="relative size-20 shrink-0 overflow-hidden rounded-[18px] bg-sunken sm:size-24">
                    {cover && <UploadedImage src={cover} alt="" sizes="96px" className="size-full object-cover" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-[15.5px] font-semibold leading-snug text-ink">{it.title}</p>
                    <p className="mt-0.5 truncate text-[13.5px] text-fg-2">
                      {it.kind === "BEFORE_AFTER" ? "Antes e depois" : `${it.images.length} ${it.images.length === 1 ? "foto" : "fotos"}`}
                      {it.productName && ` · ${it.productName}`}
                    </p>
                    {hidden && (
                      <p className="mt-1.5 inline-flex rounded-[12px] bg-sunken px-2.5 py-0.5 text-[12px] font-medium text-fg-2">
                        Oculto na vitrine: lojas de saúde usam só a galeria
                      </p>
                    )}
                  </div>
                  {/* no celular os botões ficam embaixo: ao lado, escondiam o título e o Apagar saía da tela */}
                  <div className="flex shrink-0 flex-wrap items-center justify-end gap-1 max-sm:w-full">
                    {i > 0 && (
                      <ActionButton action={movePortfolioItem.bind(null, it.id, "up")} title={`Subir ${it.title}`}>
                        <ArrowUp />
                        <span className="sr-only">Subir {it.title}</span>
                      </ActionButton>
                    )}
                    {i < items.length - 1 && (
                      <ActionButton action={movePortfolioItem.bind(null, it.id, "down")} title={`Descer ${it.title}`}>
                        <ArrowDown />
                        <span className="sr-only">Descer {it.title}</span>
                      </ActionButton>
                    )}
                    {!hidden && <PortfolioShareButton slug={store.slug} id={it.id} title={it.title} />}
                    <ButtonLink href={`/painel/trabalhos/${it.id}`} variant="ghost" size="sm" title={`Editar ${it.title}`}>
                      <Pencil />
                      <span className="sr-only">Editar {it.title}</span>
                    </ButtonLink>
                    <ActionButton
                      action={deletePortfolioItem.bind(null, it.id)}
                      confirm={`Apagar "${it.title}"? As fotos saem da sua página.`}
                      title={`Apagar ${it.title}`}
                    >
                      <Trash2 />
                      <span className="sr-only">Apagar {it.title}</span>
                    </ActionButton>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
