import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { visibleStoreWhere } from "@/lib/billing";
import { db } from "@/lib/db";
import { pushPublicKey } from "@/lib/push";
import { getTrackedQuote, quoteSnapshot } from "@/lib/quotes";
import { siteUrl } from "@/lib/site";
import { storeZone } from "@/lib/store-zone";
import { QuoteTracker } from "@/components/site/quote/quote-tracker";

// sem loja nem texto: o link pode ser colado numa conversa e virar prévia
export const metadata: Metadata = { title: "Acompanhar orçamento", robots: { index: false, follow: false } };

export default async function QuoteTrackingPage({ params, searchParams }: PageProps<"/orcamento/[id]">) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const token = typeof sp.t === "string" ? sp.t : null;
  const user = await getCurrentUser();
  const quote = await getTrackedQuote(id, token, user?.id ?? null);
  if (!quote) notFound();
  const { store, storeGone } = quote;
  const [pushKey, storeOpen] = await Promise.all([
    quote.status === "NEW" && !storeGone ? pushPublicKey() : null,
    // loja suspensa ou com plano vencido: a página dela daria "não encontrado"
    storeGone ? false : db.store.count({ where: { AND: [await visibleStoreWhere(), { slug: store.slug }] } }).then((n) => n > 0),
  ]);

  return (
    <div className="mx-auto max-w-[720px] px-4 pb-10 pt-4 sm:px-6 md:pt-8">
      <QuoteTracker
        token={token}
        pushKey={pushKey}
        origin={siteUrl()}
        initial={quoteSnapshot(quote)}
        quote={{
          id: quote.id,
          text: quote.text,
          wishDate: quote.wishDate,
          customerName: quote.customerName,
          createdAt: quote.createdAt.toISOString(),
          photos: quote.photos,
          hasAccount: quote.hasAccount,
          store: {
            name: store.name,
            logoUrl: store.logoUrl,
            brandColor: store.brandColor,
            tz: storeZone(store.state),
            href: storeOpen ? `/loja/${store.slug}` : null,
            whatsapp: storeGone ? null : store.whatsapp,
            phone: storeGone ? null : store.phone,
            gone: storeGone,
          },
        }}
      />
    </div>
  );
}
