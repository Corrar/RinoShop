import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { itemsText, shortGroups } from "@/lib/addons";
import { listAddonGroups } from "@/lib/addons-server";
import { getCurrentUser, requireUser } from "@/lib/auth";
import { parseOptionGroups } from "@/lib/cart";
import { saleRowSelect } from "@/lib/combo";
import { db } from "@/lib/db";
import { countNewOrders } from "@/lib/orders";
import { getEnrollmentDesk } from "@/lib/enrollments";
import { enrollmentTab } from "@/lib/queries/enrollment-tab";
import { getQuoteDesk } from "@/lib/queries/quote-desk";
import { memberOf } from "@/lib/staff";
import { isFashion } from "@/lib/variants";
import { loadVariants } from "@/lib/variants-server";
import { storeArea } from "@/lib/verticals";
import { productEmoji } from "@/lib/visuals";
import { AvailabilityToggle } from "@/components/painel/availability-toggle";
import { OrderAlert } from "@/components/painel/order-alert";
import { AutoPrint } from "@/components/painel/printer/auto-print";
import { pieceRow } from "@/components/painel/pieces/list";
import { chipClass } from "@/components/painel/ui";
import { TeamAddons } from "@/components/equipe/team-addons";
import { printStore } from "@/lib/printer/store";
import { TeamHeader } from "@/components/equipe/team-header";
import { TeamPieces } from "@/components/equipe/team-pieces";
import { TeamTabs } from "@/components/equipe/team-tabs";
import { toggleStaffAddon, toggleStaffProduct } from "../../actions";
import { sellStaffPiece, undoStaffPiece } from "./piece-actions";

export async function generateMetadata({ params }: PageProps<"/equipe/[slug]/produtos">): Promise<Metadata> {
  const [{ slug }, user] = await Promise.all([params, getCurrentUser()]);
  // sem acesso, quem manda a pessoa para o lugar certo é a página
  const m = user && (await memberOf(user.id, slug, "ATTENDANT"));
  return { title: m ? storeArea(m.store) : "Produtos" };
}

/** Loja de roupa: as peças da mais nova para a mais antiga, como na lista "Peças" do painel */
async function loadPieces(store: NonNullable<Awaited<ReturnType<typeof memberOf>>>["store"]) {
  const rows = await db.product.findMany({ where: { storeId: store.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { ...saleRowSelect, section: true, tags: true, imageUrl: true } });
  const variants = await loadVariants(rows.map((p) => p.id));
  return rows.map((p) => pieceRow(p, variants.get(p.id), store, productEmoji(p, store.category, store.serviceKind)));
}

/** Atendente marca o que acabou e o que voltou, no produto e no adicional (?ver=adicionais). Em loja de roupa, "Vendi" baixa o tamanho vendido no balcão. Preço, foto e o resto continuam só com o dono. */
export default async function TeamProductsPage({ params, searchParams }: PageProps<"/equipe/[slug]/produtos">) {
  const { slug } = await params;
  const user = await requireUser(undefined, `/equipe/${slug}/produtos`);
  const m = await memberOf(user.id, slug, "ATTENDANT");
  if (!m) redirect("/equipe");
  const { store } = m;
  const fashion = isFashion(store);
  const [products, pieces, newCount, quotes, groups, enrollments, enrollTab] = await Promise.all([
    fashion
      ? []
      : db.product.findMany({
          where: { storeId: store.id },
          orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
          select: { id: true, name: true, section: true, available: true, stock: true, options: true },
        }),
    fashion ? loadPieces(store) : [],
    countNewOrders(store.id),
    getQuoteDesk(store.id),
    listAddonGroups(store.id),
    getEnrollmentDesk(store.id),
    enrollmentTab(store.id),
  ]);
  const sections = [...new Set(products.map((p) => p.section))];
  // grupo que nenhum item usa não aparece para o cliente: aqui só atrapalharia
  const addons = groups.filter((g) => g.productIds.length > 0);
  const showAddons = addons.length > 0 && (await searchParams).ver === "adicionais";
  const missing = addons.reduce((n, g) => n + g.choices.filter((c) => c.off).length, 0);
  return (
    <>
      <OrderAlert initialCount={newCount} slug={store.slug} lastNumber={store.orderSeq} quotes={quotes} enrollments={enrollments} team={store.slug} />
      <TeamHeader store={store} subtitle={`${m.name} · Atendente`} />
      <AutoPrint slug={store.slug} {...printStore(store)} team={store.slug} />
      <TeamTabs slug={store.slug} active="produtos" newCount={newCount} newQuotes={quotes.newQuotes} enrollments={enrollTab} area={storeArea(store)} />
      <div className="mx-auto grid max-w-[640px] grid-cols-[minmax(0,1fr)] gap-6">
        {addons.length > 0 && (
          <nav aria-label="O que marcar" className="-mb-2 flex gap-2">
            <Link href={`/equipe/${store.slug}/produtos`} replace scroll={false} aria-current={showAddons ? undefined : "page"} className={chipClass(!showAddons, "h-11! px-4! text-[14px]!")}>
              {storeArea(store)}
            </Link>
            <Link href={`/equipe/${store.slug}/produtos?ver=adicionais`} replace scroll={false} aria-current={showAddons ? "page" : undefined} className={chipClass(showAddons, "h-11! px-4! text-[14px]!")}>
              Adicionais {missing > 0 && <span className="text-[12.5px] font-semibold text-amber-deep">{missing === 1 ? "1 acabou" : `${missing} acabaram`}</span>}
            </Link>
          </nav>
        )}
        {(!fashion || showAddons) && <p className="px-1 text-[14px] leading-snug text-fg-2">Acabou alguma coisa? Desligue aqui e o cliente para de pedir na hora.</p>}
        {showAddons && <TeamAddons groups={addons.map((g) => ({ id: g.id, name: g.name, min: g.min, choices: g.choices, short: g.short, where: itemsText(g.productIds.length) }))} action={toggleStaffAddon.bind(null, store.slug)} />}
        {fashion && !showAddons && <TeamPieces pieces={pieces} sell={sellStaffPiece.bind(null, store.slug)} undo={undoStaffPiece.bind(null, store.slug)} toggle={toggleStaffProduct.bind(null, store.slug)} />}
        {!fashion && !showAddons && products.length === 0 && <p className="rounded-[24px] bg-card p-6 text-center text-[14px] text-fg-2 shadow-float">A loja ainda não cadastrou produtos.</p>}
        {(showAddons ? [] : sections).map((s) => (
          <section key={s}>
            <h2 className="px-1 pb-2 text-[16px] font-semibold text-ink">{s}</h2>
            <ul className="divide-y divide-line overflow-hidden rounded-[24px] bg-card shadow-float">
              {products
                .filter((p) => p.section === s)
                .map((p) => ({ ...p, short: p.available ? shortGroups(parseOptionGroups(p.options))[0]?.name : undefined }))
                .map((p) => (
                  <li key={p.id} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5">
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block text-[15px] font-medium text-ink">{p.name}</span>
                      {p.short && <span className="block text-[12.5px] font-semibold text-coral [overflow-wrap:anywhere]">Não dá para pedir: acabou tudo em {p.short}</span>}
                      {p.stock != null && <span className="text-[12.5px] text-fg-3">{p.stock === 0 ? "Estoque zerado" : `${p.stock} em estoque`}</span>}
                    </span>
                    <AvailabilityToggle available={p.available} action={toggleStaffProduct.bind(null, store.slug, p.id)} name={p.name} />
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
