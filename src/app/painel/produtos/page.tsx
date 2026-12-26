import type { Metadata } from "next";
import { isAndroidApp } from "@/lib/app-mode-server";
import { daysText } from "@/lib/made-to-order";
import Link from "next/link";
import { ArrowDownUp, Camera, ChevronRight, ScanText, ClipboardList, FileSpreadsheet, Plus, Search, X } from "lucide-react";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { productPhotoEnabled } from "@/lib/product-photo/enabled";
import { db } from "@/lib/db";
import { money } from "@/lib/format";
import { parseOptionGroups } from "@/lib/cart";
import { priceText, shownPrice } from "@/lib/price-type";
import { cn, normalize } from "@/lib/utils";
import { productEmoji } from "@/lib/visuals";
import { ItemArt } from "@/components/site/item-art";
import { AvailabilityToggle } from "@/components/painel/availability-toggle";
import { TagPill } from "@/app/(site)/perfil/parts";
import { LimitMeter, SavedToast } from "@/components/painel/limit-meter";
import { addSuggestedServices, toggleProductAvailable } from "./actions";
import { productSaved } from "./saved";
import { SuggestedServices } from "@/components/painel/suggested-services";
import { cleanServiceKind, defaultServiceKind, serviceKindLabel, serviceSuggestions } from "@/lib/service-kinds";
import { sectionIds } from "@/lib/section-ids";
import { catalogWord, storeKindOf, type StoreKind } from "@/lib/verticals";
import { parseComboItems, saleView, type SaleView } from "@/lib/combo";
import { saleText } from "@/lib/sale-hours";
import { groupBySection } from "@/lib/menu-order";

export const metadata: Metadata = { title: "Produtos" };

type Product = Awaited<ReturnType<typeof db.product.findMany>>[number] & { stockAlerts: { id: string }[] };

const FILTERS = [
  { key: "todos", label: "Todos", test: () => true },
  { key: "venda", label: "À venda", test: (p: Product) => p.available },
  { key: "esgotados", label: "Esgotados", test: (p: Product) => !p.available },
  // acabou o estoque ou tem cliente esperando voltar: é o que o Início conta (o que a loja só tirou do ar fica fora)
  { key: "repor", label: "Para repor", test: (p: Product) => !p.available && ((p.stock != null && p.stock <= 0) || p.stockAlerts.length > 0) },
  { key: "promo", label: "Em promoção", test: (p: Product) => p.promoPrice != null && p.promoPrice < p.price },
  { key: "destaques", label: "Destaques", test: (p: Product) => p.featured },
  { key: "semfoto", label: "Sem foto", test: (p: Product) => !p.imageUrl },
] as const;

export default async function ProdutosPage({ searchParams }: PageProps<"/painel/produtos">) {
  const sp = await searchParams;
  const { store } = await requireMerchant();
  const inApp = await isAndroidApp();
  const [products, limits] = await Promise.all([
    db.product.findMany({
      where: { storeId: store.id },
      // a mesma ordem da vitrine: o lojista vê aqui o que o cliente vê lá
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: { stockAlerts: { select: { id: true }, take: 1 } },
    }),
    getStoreLimits(store.id),
  ]);
  const reached = limits.maxProducts != null && products.length >= limits.maxProducts;
  const storeKind = storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices });
  const service = storeKind === "service";
  const byId = new Map(products.map((p) => [p.id, p]));
  const kind = cleanServiceKind(store.serviceKind) ?? defaultServiceKind(store.category.slug);

  const filterKey = FILTERS.some((f) => f.key === sp.filtro) ? String(sp.filtro) : "todos";
  const filter = FILTERS.find((f) => f.key === filterKey)!;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 60) : "";
  const nq = normalize(q);
  const shown = products.filter(
    (p) => filter.test(p) && (!nq || normalize(`${p.name} ${p.section} ${p.tags}`).includes(nq)),
  );

  const sections = new Map<string, Product[]>(groupBySection(shown).map((g) => [g.section, g.items]));
  const ids = sectionIds([...sections.keys()], "secao-");
  const noPhoto = products.filter((p) => !p.imageUrl);

  const href = (filtro: string, busca = q) => {
    const u = new URLSearchParams();
    if (filtro !== "todos") u.set("filtro", filtro);
    if (busca) u.set("q", busca);
    const s = u.toString();
    return s ? `/painel/produtos?${s}` : "/painel/produtos";
  };

  const forSale = products.filter((p) => p.available).length;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 sm:gap-7">
      <header className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0 max-w-2xl">
          <p className="text-[13.5px] font-medium text-fg-3">Catálogo</p>
          <h1 className="mt-1 text-[30px] font-bold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[38px]">Produtos</h1>
          <p className="mt-2 text-[15px] leading-snug text-fg-2">
            O que você vende, com preço e foto. {storeKind === "food" ? "Organize por seções, como num cardápio." : "Organize por seções, para o cliente achar rápido."}
          </p>
        </div>
        {reached ? (
          <div className="flex flex-wrap gap-2.5 sm:shrink-0">
            <Link href="/painel/produtos/organizar" className={btn("line")}>
              <ArrowDownUp />
              Organizar
            </Link>
            {!inApp && (
              <Link href="/painel/plano" className={cn(btn("dark"), "flex-1 sm:flex-none")}>
                Aumentar limite
              </Link>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap gap-2.5 sm:shrink-0">
            {products.length > 1 && (
              <Link href="/painel/produtos/organizar" className={btn("line")}>
                <ArrowDownUp />
                Organizar
              </Link>
            )}
            {/* lê o cardápio fotografado (não é a foto do produto: essa fica dentro de cada produto) */}
            {productPhotoEnabled() && (
              <Link href="/painel/produtos/foto" className={btn("line")}>
                <ScanText />
                {storeKind === "food" ? "Ler cardápio" : "Ler tabela"}
              </Link>
            )}
            <Link href="/painel/produtos/importar" className={btn("line")}>
              <FileSpreadsheet />
              Importar
            </Link>
            <Link href="/painel/produtos/novo" className={cn(btn("dark"), "flex-1 sm:flex-none")}>
              <Plus />
              Novo produto
            </Link>
          </div>
        )}
      </header>

      <SavedToast message={productSaved(sp.salvo, store.status, storeKind)} />

      {products.length > 0 && (
        <div className="grid grid-cols-3 gap-px overflow-hidden rounded-[28px] bg-line shadow-float" aria-label="Resumo do catálogo">
          <Stat label="No catálogo" value={products.length} />
          <Stat label="À venda" value={forSale} />
          <Stat label="Sem foto" value={noPhoto.length} alert={noPhoto.length > 0} href={noPhoto.length > 0 ? href("semfoto") : undefined} />
        </div>
      )}

      <LimitMeter used={products.length} max={limits.maxProducts} noun="produtos" inApp={inApp} />

      {products.length === 0 && service && !reached && (
        <SuggestedServices kindLabel={serviceKindLabel(kind)} suggestions={serviceSuggestions(kind)} action={addSuggestedServices} />
      )}

      {store.catalogOnRequest && products.length > 0 && <OnRequestNote withOffers />}

      {products.length === 0 ? (
        store.catalogOnRequest ? <OnRequestNote withOffers={false} /> : <EmptyCatalog photoOn={productPhotoEnabled()} kind={storeKind} />
      ) : (
        <>
          {/* busca + filtros com contagem */}
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-center">
            <nav aria-label="Filtrar produtos" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1 lg:order-1 lg:mx-0 lg:px-0">
              {FILTERS.map((f, i) => {
                const count = products.filter(f.test).length;
                const active = f.key === filterKey;
                if (count === 0 && i > 0 && !active) return null;
                return (
                  <Link
                    key={f.key}
                    href={href(f.key)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "inline-flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-[14px] font-semibold whitespace-nowrap transition-colors",
                      active ? "bg-ink text-on-ink" : "bg-card text-fg-2 shadow-float hover:text-ink",
                    )}
                  >
                    {f.label}
                    <span className={cn("text-[12.5px] tabular-nums", active ? "text-on-ink/60" : "text-fg-3")}>{count}</span>
                  </Link>
                );
              })}
            </nav>
            <form action="/painel/produtos" className="relative lg:order-2" role="search">
              {filterKey !== "todos" && <input type="hidden" name="filtro" value={filterKey} />}
              <Search className="pointer-events-none absolute left-4 top-1/2 size-[18px] -translate-y-1/2 text-fg-3" />
              <input
                name="q"
                defaultValue={q}
                placeholder="Buscar no catálogo"
                aria-label="Buscar produto"
                className="h-12 w-full rounded-full bg-card pl-11 pr-11 text-[15px] text-ink shadow-float outline-none placeholder:text-fg-3 focus:ring-[1.5px] focus:ring-ink"
              />
              {q && (
                <Link
                  href={href(filterKey, "")}
                  aria-label="Limpar busca"
                  className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-fg-3 hover:bg-hover hover:text-fg"
                >
                  <X className="size-4" />
                </Link>
              )}
            </form>
          </div>

          {/* fotos faltando: produtos com foto chamam mais atenção */}
          {noPhoto.length > 0 && (filterKey === "todos" || filterKey === "semfoto") && !q && (
            <Link
              href={`/painel/produtos/${noPhoto[0].id}?proximo=semfoto`}
              className={cn(SURFACE, "group flex items-center gap-4 p-4 pr-5 transition-transform active:scale-[.99] sm:p-5")}
            >
              <span className="grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] border-ink text-ink">
                <Camera className="size-[18px]" />
              </span>
              <span className="grid min-w-0 flex-1 gap-0.5 leading-snug">
                <b className="text-[15px] font-semibold text-ink">
                  {noPhoto.length === products.length
                    ? "Nenhum produto tem foto ainda"
                    : `${noPhoto.length} ${noPhoto.length === 1 ? "produto está" : "produtos estão"} sem foto`}
                </b>
                <span className="text-[13px] text-fg-2">Toque aqui: o app abre um por um, é só escolher a foto e salvar.</span>
              </span>
              <span className="shrink-0 text-[13.5px] font-semibold text-ink">Pôr fotos</span>
              <ChevronRight className="size-[18px] shrink-0 text-fg-3 transition-transform group-hover:translate-x-0.5 group-hover:text-ink" />
            </Link>
          )}

          {/* atalhos para as seções */}
          {sections.size > 1 && (
            <nav aria-label="Seções do catálogo" className="no-scrollbar -mx-4 -mb-2 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0">
              {[...sections.entries()].map(([section, items], i) => (
                <a
                  key={section}
                  href={`#${ids[i]}`}
                  className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border-[1.5px] border-line-2 px-3 text-[13px] font-semibold text-fg-2 transition-colors hover:border-ink hover:text-ink"
                >
                  {section}
                  <span className="font-medium tabular-nums text-fg-3">{items.length}</span>
                </a>
              ))}
            </nav>
          )}

          {shown.length === 0 ? (
            <div className={cn(SURFACE, "grid justify-items-center gap-1.5 px-6 py-12 text-center")}>
              <span className="grid size-12 place-items-center rounded-full border-[1.5px] border-line-2 text-fg-2">
                <Search className="size-5" />
              </span>
              <p className="mt-2 text-[18px] font-semibold tracking-[-0.01em] text-ink">Nada por aqui</p>
              <p className="max-w-sm text-[14px] text-fg-2">
                {q ? `Nenhum produto com “${q}”` : "Nenhum produto neste filtro"}. Tente outro filtro ou busca.
              </p>
              <Link href="/painel/produtos" className={cn(btn("line"), "mt-3")}>
                Ver todos
              </Link>
            </div>
          ) : (
            [...sections.entries()].map(([section, items], i) => (
              <section key={section} id={ids[i]} className="grid scroll-mt-20 gap-3">
                <h2 className="flex items-baseline gap-2 px-1 text-[20px] font-semibold tracking-[-0.02em] text-ink">
                  {section}
                  <span className="text-[14px] font-medium text-fg-3 tabular-nums">{items.length}</span>
                </h2>
                <ul className={cn(SURFACE, "divide-y divide-line px-4 sm:px-5")}>
                  {items.map((p) => (
                    <ProductRow key={p.id} product={p} sale={saleView(p, byId, storeKind)} emoji={productEmoji(p, store.category)} />
                  ))}
                </ul>
              </section>
            ))
          )}
        </>
      )}
    </div>
  );
}

const SURFACE = "rounded-[28px] bg-card shadow-float";

/** Botão em pílula: escuro (principal) ou contornado */
function btn(kind: "dark" | "line") {
  return cn(
    "inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-full px-5 text-[15px] font-semibold sm:px-6 transition-[opacity,background-color,transform] active:scale-[.98] [&_svg]:size-[18px]",
    kind === "dark" ? "bg-ink text-on-ink hover:opacity-90" : "border-[1.5px] border-ink text-ink hover:bg-sunken/60",
  );
}

function Stat({ label, value, alert, href }: { label: string; value: number; alert?: boolean; href?: string }) {
  const body = (
    <>
      <p className="flex items-center gap-1 truncate text-[12.5px] font-medium text-fg-2 sm:text-[13px]">
        {label}
        {href && <ChevronRight className="size-3.5 shrink-0" />}
      </p>
      <p className={cn("mt-1.5 text-[26px] font-bold leading-none tracking-[-0.03em] tabular-nums sm:text-[30px]", alert ? "text-coral" : "text-ink")}>
        {value}
      </p>
    </>
  );
  return href ? (
    <Link href={href} className="min-w-0 bg-card px-4 py-4 transition-colors hover:bg-sunken/50 sm:px-5">
      {body}
    </Link>
  ) : (
    <div className="min-w-0 bg-card px-4 py-4 sm:px-5">{body}</div>
  );
}

function ProductRow({ product: p, sale, emoji }: { product: Product; sale: SaleView; emoji: string }) {
  const combo = parseComboItems(p.comboItems).length > 0;
  // o mesmo preço que o cliente lê: zero com o tamanho pago mostra o tamanho mais barato
  const price = shownPrice({ ...p, options: parseOptionGroups(p.options) });
  const promo = price.promoPrice != null && price.promoPrice < price.price;
  const off = promo ? Math.round((1 - price.promoPrice! / price.price) * 100) : 0;
  return (
    <li className="flex items-center gap-2 py-3.5">
      <Link href={`/painel/produtos/${p.id}`} className="group flex min-w-0 flex-1 items-center gap-3.5">
        <ItemArt
          name={p.name}
          imageUrl={p.imageUrl}
          emoji={emoji}
          dim={!p.available}
          rounded="rounded-[16px]"
          className="size-[68px]"
        />
        <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] gap-0.5">
          <span className={cn("line-clamp-2 text-[15.5px] font-semibold leading-snug tracking-[-0.01em]", p.available ? "text-ink" : "text-fg-2")}>
            {p.name}
          </span>
          <span className="flex flex-wrap items-baseline gap-x-1.5 text-[14px]">
            {promo ? (
              <>
                <b className="font-semibold text-ink">{money(price.promoPrice!)}</b>
                <s className="text-[12.5px] text-fg-3">{money(price.price)}</s>
                <span className="text-[12.5px] font-semibold text-mint-deep">-{off}%</span>
              </>
            ) : (
              <b className="font-semibold text-ink">{priceText(price)}</b>
            )}
          </span>
          {(p.featured || !p.available || p.stock != null || p.leadTimeDays != null || combo || sale.windows.length > 0) && (
            <span className="mt-1 flex flex-wrap gap-1.5">
              {p.featured && <TagPill size="sm">Destaque</TagPill>}
              {combo && <TagPill size="sm">Combo</TagPill>}
              {!p.available && <TagPill size="sm" muted>Esgotado</TagPill>}
              {/* à venda aqui, mas o cliente vê esgotado: um dos itens acabou ou não pode mais entrar */}
              {combo && p.available && !sale.available && <TagPill size="sm" muted>Falta item do combo</TagPill>}
              {sale.windows.length > 0 && (
                // texto comprido quebra dentro do cartão: a TagPill é de uma linha só
                <span className="inline-flex max-w-full items-center rounded-[12px] border-[1.5px] border-line-2 px-2.5 py-[3px] text-[11.5px] font-semibold leading-[15px] text-fg-2">
                  Só {saleText(sale.windows)}
                </span>
              )}
              {p.leadTimeDays != null && (
                <TagPill size="sm" muted>
                  Encomenda · {daysText(p.leadTimeDays)}
                </TagPill>
              )}
              {p.stock != null && p.stock > 0 && (
                <TagPill size="sm" muted={p.stock > 5}>
                  {p.stock === 1 ? "1 em estoque" : `${p.stock} em estoque`}
                </TagPill>
              )}
            </span>
          )}
        </span>
      </Link>
      <AvailabilityToggle compact available={p.available} action={toggleProductAvailable.bind(null, p.id)} name={p.name} />
    </li>
  );
}

/** Loja em "produtos sob consulta": cadastrar é opcional, só para destacar ofertas */
function OnRequestNote({ withOffers }: { withOffers: boolean }) {
  return (
    <section className={cn(SURFACE, withOffers ? "flex items-start gap-3.5 p-5" : "grid justify-items-center gap-1.5 px-6 py-12 text-center")}>
      <span className={cn("grid shrink-0 place-items-center rounded-full bg-sunken text-ink", withOffers ? "size-10" : "size-14")}>
        <ClipboardList className={withOffers ? "size-5" : "size-6"} />
      </span>
      <div className={withOffers ? "min-w-0" : "grid justify-items-center gap-1.5"}>
        <p className={cn("font-semibold tracking-[-0.02em] text-ink", withOffers ? "text-[16px]" : "mt-3 text-[22px]")}>
          Sua loja está com produtos sob consulta
        </p>
        <p className="max-w-md text-[14.5px] leading-relaxed text-fg-2">
          {withOffers
            ? "Os produtos daqui aparecem na sua página como \"Ofertas\", abaixo de \"Mande sua lista\". Não precisa cadastrar o resto do estoque."
            : "Não precisa cadastrar o estoque: o cliente pergunta pelo WhatsApp ou manda a lista de compras. Se quiser, destaque algumas ofertas da semana."}
        </p>
        {!withOffers && (
          <div className="mt-4 grid w-full max-w-sm gap-2.5 sm:flex sm:w-auto sm:max-w-none">
            <Link href="/painel/produtos/novo" className={btn("line")}>
              <Plus /> Destacar uma oferta
            </Link>
            <Link href="/painel/loja?secao=tipo" className={btn("line")}>
              Mudar em Minha loja
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

function EmptyCatalog({ photoOn, kind }: { photoOn: boolean; kind: StoreKind }) {
  return (
    <section className={cn(SURFACE, "grid justify-items-center gap-1.5 px-6 py-12 text-center")}>
      <span className="grid size-14 place-items-center rounded-full border-[1.5px] border-ink text-ink">
        <Plus className="size-6" />
      </span>
      <p className="mt-3 text-[22px] font-semibold tracking-[-0.02em] text-ink">Monte seu {catalogWord(kind)}</p>
      <p className="max-w-sm text-[14.5px] leading-relaxed text-fg-2">
        Cadastre seus produtos mais vendidos com foto e preço. Lojas com produtos recebem bem mais contatos.
      </p>
      <div className="mt-4 grid w-full max-w-sm gap-2.5 sm:flex sm:w-auto sm:max-w-none">
        <Link href="/painel/produtos/novo" className={btn("dark")}>
          <Plus /> Cadastrar o primeiro
        </Link>
        {photoOn && (
          <Link href="/painel/produtos/foto" className={btn("line")}>
            <ScanText /> {kind === "food" ? "Ler cardápio por foto" : "Ler tabela por foto"}
          </Link>
        )}
        <Link href="/painel/produtos/importar" className={btn("line")}>
          <FileSpreadsheet /> Importar planilha
        </Link>
      </div>
    </section>
  );
}
