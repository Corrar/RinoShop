import "server-only";
import { db } from "@/lib/db";
import { countNewQuotes } from "@/lib/quotes";

/** Orçamentos da loja para o contador do menu e o aviso sonoro (menu, abas e /api/painel/pedidos contam igual) */
export type QuoteDesk = {
  /** esperando a resposta da loja */
  newQuotes: number;
  /** o mais novo deles: é por ele que o painel sabe se já tocou */
  newestQuote: { id: string; createdAt: string } | null;
  /** muda com qualquer orçamento novo, respondido, decidido ou apagado */
  quotesVersion: string;
};

export async function getQuotesVersion(storeId: string): Promise<string> {
  const a = await db.quote.aggregate({ where: { storeId }, _max: { updatedAt: true }, _count: { _all: true } });
  return `${a._max.updatedAt?.getTime() ?? 0}-${a._count._all}`;
}

export async function getQuoteDesk(storeId: string, version?: string): Promise<QuoteDesk> {
  // a versão vem antes: orçamento que chegar entre as consultas muda a próxima versão, em vez de passar batido
  const quotesVersion = version ?? (await getQuotesVersion(storeId));
  const [newQuotes, newest] = await Promise.all([
    countNewQuotes(storeId),
    db.quote.findFirst({ where: { storeId, status: "NEW" }, orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true } }),
  ]);
  return { newQuotes, newestQuote: newest && { id: newest.id, createdAt: newest.createdAt.toISOString() }, quotesVersion };
}
