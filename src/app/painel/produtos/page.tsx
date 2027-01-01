import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Camera, Search, X } from "lucide-react";
import { ConvertAddons } from "@/components/painel/addons/convert";
import { line } from "@/components/painel/pills";
import { EmptyCatalog, OnRequestEmpty, firstWay } from "@/components/painel/catalog/empty";
import { CatalogHead } from "@/components/painel/catalog/head";
import { HintLine } from "@/components/painel/catalog/hint";
import { CatalogMenu, type MenuEntry } from "@/components/painel/catalog/menu";
import { CatalogRow } from "@/components/painel/catalog/row";
import { ItemCheckNotice } from "@/components/painel/item-check/notice";
import { LimitMeter, SavedToast } from "@/components/painel/limit-meter";
import { LinkPhotos } from "@/components/painel/link/photos";
import { PhotoWaiting } from "@/components/painel/photo/waiting";
import { PiecesPage } from "@/components/painel/pieces/pieces-page";
import { SURFACE } from "@/components/painel/surface";
import { GlassTabs } from "@/components/ui/glass";
import { NOT_ADDONS_COOKIE, convertItem } from "@/lib/addon-convert";
import { addonSuspects } from "@/lib/addon-suspects";
import { itemsText } from "@/lib/addons";
import { isAndroidApp } from "@/lib/app-mode-server";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { SEARCH_FROM, chipsOf, filterOf, filterTest, photoCounts } from "@/lib/catalog-list";
import { saleView } from "@/lib/combo";
import { db } from "@/lib/db";
import { loadItemChecks } from "@/lib/item-check/server";
import { groupBySection } from "@/lib/menu-order";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { isServiceStore, readyMenus, worksFirst } from "@/lib/ready-items";
import { sectionIds } from "@/lib/section-ids";
import { countForSale, menuFirst } from "@/lib/store-review/on-request";
import { cn, normalize } from "@/lib/utils";
import { isFashion } from "@/lib/variants";
import { itemsTitle, storeKindOf } from "@/lib/verticals";
import { COURSE_EMOJI, productEmoji } from "@/lib/visuals";
import { productSaved } from "./saved";

/** O nome da área no menu desta loja */
export async function generateMetadata(): Promise<Metadata> {
  const { store } = await requireMerchant();
  return { title: itemsTitle(storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices })) };
}

export default async function ProdutosPage({ searchParams }: PageProps<"/painel/produtos">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  if (isFashion(store)) return PiecesPage({ store, filtro: sp.filtro, busca: sp.q, salvo: sp.salvo });
  const inApp = await isAndroidApp();
  const [products, limits, addons, classRows, checks] = await Promise.all([
    db.product.findMany({
      where: { storeId: store.id },
      // a mesma ordem da vitrine: o lojista vê aqui o que o cliente vê lá
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      include: { stockAlerts: { select: { id: true }, take: 1 } },
    }),
    getStoreLimits(store.id),
    db.addonGroup.findMany({ where: { storeId: store.id }, select: { choices: true } }),
    db.courseClass.groupBy({ by: ["productId"], where: { storeId: store.id }, _count: { _all: true } }),
    // é só um aviso: se a conferência falhar, a lista abre do mesmo jeito
    loadItemChecks(store).catch((e) => {
      console.error("[item-check] aviso em Produtos", e);
      return { items: [], pending: 0 };
    }),
  ]);
  const classCount = new Map(classRows.map((c) => [c.productId, c._count._all]));
  const reached = limits.maxProducts != null && products.length >= limits.maxProducts;
  const kind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const byId = new Map(products.map((p) => [p.id, p]));
  const empty = products.length === 0;
  const about = { ...store, categorySlug: store.category.slug };
  const ready = readyMenus(about, products.map((p) => p.name));
  const list = ready.first && !reached && !store.catalogOnRequest ? ready[ready.first] : null;
  const reads = productPhotoEnabled();

  const sales = new Map(products.map((p) => [p.id, saleView(p, byId, kind)]));
  const active = filterOf(sp.filtro);
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  const nq = normalize(q);
  const shown = products.filter((p) => filterTest(active)(p, sales.get(p.id)!) && (!nq || normalize(`${p.name} ${p.section} ${p.tags}`).includes(nq)));
  const sections = groupBySection(shown);
  const ids = sectionIds(sections.map((g) => g.section), "secao-");

  const href = (filtro: string, busca = q) => {
    const u = new URLSearchParams();
    if (filtro !== "todos") u.set("filtro", filtro);
    if (busca) u.set("q", busca);
    const s = u.toString();
    return s ? `/painel/produtos?${s}` : "/painel/produtos";
  };

  const photos = photoCounts(about);
  const noPhoto = photos ? products.filter((p) => !p.imageUrl) : [];
  const chips = chipsOf(products.map((p) => ({ p, sale: sales.get(p.id)! })), { active, photos, kind });
  // com o filtro "Sem foto" à vista, ele já chama. Dentro dele, ou sem filtro nenhum, a linha leva à primeira
  const askPhotos = noPhoto.length > 0 && !q && (active === "semfoto" || (active === "todos" && !chips.some((c) => c.key === "semfoto")));
  // uma sugestão por vez: o que pode ficar melhor, as fotos, e por último o que falta olhar
  const askCheck = active === "todos" && !q && (checks.items.length > 0 || (checks.pending > 0 && !askPhotos));
  const search = products.length >= SEARCH_FROM || q !== "";

  // a mesma conta da página da loja: com itens suficientes, eles vêm antes da caixa de perguntar
  const extra = store.catalogOnRequest && store.extraCategoryId ? await db.category.findUnique({ where: { id: store.extraCategoryId }, select: { slug: true } }) : null;
  const itemsFirst = menuFirst({ catalogOnRequest: store.catalogOnRequest, categories: [store.category.slug, extra?.slug] }, countForSale(products));

  // adicional cadastrado como produto (cardápio importado, planilha): oferece transformar
  const suspects = active === "todos" && !q ? addonSuspects(products, kind) : null;
  const notAddons = suspects != null && (await cookies()).get(NOT_ADDONS_COOKIE)?.value === suspects.key;

  const out = addons.flatMap((g) => (Array.isArray(g.choices) ? (g.choices as { name?: string; off?: boolean }[]) : [])).filter((c) => c?.off === true).map((c) => String(c.name ?? ""));
  const menu: (MenuEntry | false)[] = [
    empty && !reached && { icon: "add", label: kind === "service" ? "Novo serviço" : "Novo produto", href: NEW },
    products.length > 1 && { icon: "sort", label: "Organizar", hint: "Ordem, seções e destaques", href: "/painel/produtos/organizar" },
    { icon: "addons", label: "Adicionais", href: "/painel/produtos/adicionais", hint: out.length ? `Em falta: ${out.slice(0, 3).join(", ")}${out.length > 3 ? ` e mais ${out.length - 3}` : ""}` : undefined },
    checks.pending > 0 && !askCheck && { icon: "check", label: "Conferir itens", hint: `${itemsText(checks.pending)} para olhar`, href: "/painel/produtos/conferir" },
    !!list && { icon: "ready", label: "Lista pronta", href: "/painel/produtos/comecar" },
    empty && !reached && kind !== "food" && { icon: "works", label: "Fotos do meu trabalho", href: "/painel/produtos/comecar?por=trabalhos" },
    !reached && reads && { icon: "read", label: kind === "food" ? "Ler cardápio por foto" : "Ler tabela por foto", href: "/painel/produtos/foto" },
    !reached && reads && { icon: "link", label: "Trazer pelo link", href: "/painel/produtos/link" },
    !reached && { icon: "sheet", label: "Importar planilha", href: "/painel/produtos/importar" },
    // na loja vazia ele já está na tela
    (!empty || store.catalogOnRequest) && { icon: "guide", label: "Falar com o Assistente", href: "/painel/assistente" },
  ];
  const nearLimit = limits.maxProducts != null && products.length >= limits.maxProducts * 0.8;
  const meter = <LimitMeter used={products.length} max={limits.maxProducts} noun={kind === "service" ? "serviços" : "produtos"} inApp={inApp} />;
  const art = photos || products.some((p) => p.imageUrl);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:gap-6">
      <CatalogHead title={itemsTitle(kind)} add={empty || reached ? null : { href: NEW, label: "Novo", name: kind === "service" ? "Novo serviço" : "Novo produto" }}>
        <CatalogMenu entries={menu.filter((e) => e !== false)} />
      </CatalogHead>

      {reads && <PhotoWaiting storeSlug={store.slug} />}
      {reads && <LinkPhotos storeSlug={store.slug} />}
      <SavedToast message={productSaved(sp.salvo, store.status, kind)} />
      {reached && meter}
      <ConvertAddons storeId={store.id} suspects={suspects} items={suspects ? products.map((p, i) => convertItem(p, i, productEmoji(p, store.category))) : []} dismissed={notAddons} place="produtos" />

      {empty ? (
        store.catalogOnRequest ? (
          <OnRequestEmpty />
        ) : (
          <EmptyCatalog
            way={firstWay({ kind, works: worksFirst(about) ? await db.portfolioItem.count({ where: { storeId: store.id } }) : null, reads, ready: ready.items != null || isServiceStore(about) ? (list?.rows.map((r) => r.name) ?? []) : [] })}
            // loja que não diz o que vende (Outros) ou garagem: a lista de serviços é o segundo caminho
            list={list ? { label: ready.items != null || isServiceStore(about) ? "Escolher numa lista pronta" : "Presto serviços: ver a lista" } : null}
          />
        )
      ) : (
        <>
          {(search || chips.length > 0) && (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 lg:flex lg:items-center lg:justify-between">
              {search && (
                <form action="/painel/produtos" className="relative lg:order-2 lg:w-[300px]" role="search">
                  {active !== "todos" && <input type="hidden" name="filtro" value={active} />}
                  <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-fg-3" aria-hidden />
                  <input name="q" defaultValue={q} placeholder="Buscar" aria-label="Buscar item" enterKeyHint="search" className="h-11 w-full rounded-full bg-card pl-11 pr-12 text-[16px] text-ink shadow-float outline-none placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink" />
                  {q && (
                    <Link href={href(active, "")} aria-label="Limpar busca" className="absolute right-0 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full text-fg-2 hover:text-ink">
                      <X className="size-4" aria-hidden />
                    </Link>
                  )}
                </form>
              )}
              {chips.length > 0 && <GlassTabs label="Filtrar itens" value={active} items={chips.map((c) => ({ ...c, href: href(c.key) }))} />}
            </div>
          )}

          {/* lista comprida: salta para a seção. Filtrando ou procurando, ela já está curta */}
          {search && active === "todos" && !q && sections.length > 2 && (
            <nav aria-label="Seções" className="no-scrollbar -mx-4 flex gap-4 overflow-x-auto px-5 lg:mx-0 lg:px-1">
              {sections.map(({ section }, i) => (
                <a key={section} href={`#${ids[i]}`} className="hit-y relative inline-flex h-7 shrink-0 items-center text-[13.5px] font-semibold text-fg-2 hover:text-ink">
                  {section}
                </a>
              ))}
            </nav>
          )}

          {askCheck ? (
            <ItemCheckNotice count={checks.items.length} pending={checks.pending} />
          ) : (
            askPhotos && (
              <HintLine icon={<Camera />} href={`/painel/produtos/${noPhoto[0].id}?proximo=semfoto`} action="Pôr fotos">
                {active === "semfoto" ? "Uma por uma, em sequência" : "Nenhum item tem foto"}
              </HintLine>
            )
          )}

          {shown.length === 0 ? (
            <div className={cn(SURFACE, "grid justify-items-center gap-4 px-6 py-10 text-center")}>
              <p className="text-[15px] text-fg-2">{q ? `Nenhum item com “${q}”.` : "Nenhum item neste filtro."}</p>
              <Link href="/painel/produtos" className={line}>
                Ver todos
              </Link>
            </div>
          ) : (
            sections.map(({ section, items }, i) => (
              <section key={section} id={ids[i]} className="grid scroll-mt-20 grid-cols-[minmax(0,1fr)] gap-2">
                {/* seção única não separa nada: fica para o leitor de tela */}
                <h2 className={sections.length > 1 ? "px-1 text-[17px] font-semibold tracking-[-0.015em] text-ink" : "sr-only"}>{section}</h2>
                <ul className={cn(SURFACE, "divide-y divide-line px-4 sm:px-5")}>
                  {items.map((p) => (
                    <CatalogRow key={p.id} product={p} classes={classCount.get(p.id) ?? 0} sale={sales.get(p.id)!} kind={kind} art={art} emoji={p.course != null ? COURSE_EMOJI : productEmoji(p, store.category, store.serviceKind)} />
                  ))}
                </ul>
              </section>
            ))
          )}

          {nearLimit && !reached && meter}
          {store.catalogOnRequest && (
            <p className="px-1 text-[13.5px] leading-snug text-fg-2">
              {itemsFirst ? "Estes itens aparecem primeiro na sua página. Quem não achar o que procura pergunta no WhatsApp." : "Produtos sob consulta: estes aparecem na sua página como “Ofertas”, abaixo de “Mande sua lista”."}{" "}
              <Link href="/painel/loja?secao=tipo" className="hit-y relative font-semibold text-ink underline underline-offset-4">
                Mudar
              </Link>
            </p>
          )}
        </>
      )}
    </div>
  );
}

const NEW = "/painel/produtos/novo";
