import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { countNewOrders } from "@/lib/orders";
import { getQuoteDesk } from "@/lib/queries/quote-desk";
import { memberOf } from "@/lib/staff";
import { AvailabilityToggle } from "@/components/painel/availability-toggle";
import { OrderAlert } from "@/components/painel/order-alert";
import { AutoPrint } from "@/components/painel/printer/auto-print";
import { storeKindOf } from "@/lib/verticals";
import { TeamHeader } from "@/components/equipe/team-header";
import { TeamTabs } from "@/components/equipe/team-tabs";
import { toggleStaffProduct } from "../../actions";

export const metadata: Metadata = { title: "Produtos" };

/** Atendente marca o que acabou e o que voltou. Preço, foto e o resto continuam só com o dono. */
export default async function TeamProductsPage({ params }: PageProps<"/equipe/[slug]/produtos">) {
  const { slug } = await params;
  const user = await requireUser(undefined, `/equipe/${slug}/produtos`);
  const m = await memberOf(user.id, slug, "ATTENDANT");
  if (!m) redirect("/equipe");
  const { store } = m;
  const [products, newCount, quotes] = await Promise.all([
    db.product.findMany({
      where: { storeId: store.id },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      select: { id: true, name: true, section: true, available: true, stock: true },
    }),
    countNewOrders(store.id),
    getQuoteDesk(store.id),
  ]);
  const sections = [...new Set(products.map((p) => p.section))];
  return (
    <>
      <OrderAlert initialCount={newCount} slug={store.slug} lastNumber={store.orderSeq} quotes={quotes} team={store.slug} />
      <TeamHeader store={store} subtitle={`${m.name} · Atendente`} />
      <AutoPrint slug={store.slug} storeName={store.name} service={storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service"} team={store.slug} />
      <TeamTabs slug={store.slug} active="produtos" newCount={newCount} newQuotes={quotes.newQuotes} />
      <div className="mx-auto grid max-w-[640px] gap-6">
        <p className="px-1 text-[14px] leading-snug text-fg-2">Acabou alguma coisa? Desligue aqui e o cliente para de pedir na hora.</p>
        {products.length === 0 && <p className="rounded-[24px] bg-card p-6 text-center text-[14px] text-fg-2 shadow-float">A loja ainda não cadastrou produtos.</p>}
        {sections.map((s) => (
          <section key={s}>
            <h2 className="px-1 pb-2 text-[16px] font-semibold text-ink">{s}</h2>
            <ul className="divide-y divide-line overflow-hidden rounded-[24px] bg-card shadow-float">
              {products
                .filter((p) => p.section === s)
                .map((p) => (
                  <li key={p.id} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5">
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block text-[15px] font-medium text-ink">{p.name}</span>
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
