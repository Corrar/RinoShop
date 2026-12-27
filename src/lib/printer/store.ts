import "server-only";
import { publicCnpj } from "@/lib/document";
import { storeKindOf } from "@/lib/verticals";

type Row = { name: string; logoUrl: string | null; document: string | null; offersServices: boolean; category: { slug: string } };

/** O que a impressora mostra da loja. Vai para o navegador do dono e do atendente: o CPF fica aqui no servidor. */
export const printStore = (store: Row) => ({
  storeName: store.name,
  service: storeKindOf({ categorySlug: store.category.slug, offersServices: store.offersServices }) === "service",
  logoUrl: store.logoUrl,
  cnpj: publicCnpj(store.document),
});
