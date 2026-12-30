"use server";

import { isAndroidApp } from "@/lib/app-mode-server";
import { requireMerchant } from "@/lib/auth";
import { getStoreLimits } from "@/lib/billing";
import { db } from "@/lib/db";
import { afterItemSaved } from "@/lib/item-check/server";
import { productLimitMessage } from "@/lib/plan-rules";
import { refreshProductPages } from "@/lib/product-availability";
import { revalidatePath } from "@/lib/public-cache";
import { alertBackInStockLater } from "@/lib/stock-alert";
import { MAX_DEEDS, parseDeeds } from "@/lib/store-guide/deeds/check";
import { readyDeeds } from "@/lib/store-guide/deeds/ready";
import { runDeeds } from "@/lib/store-guide/deeds/run";
import type { DeedReply } from "@/lib/store-guide/deeds/types";
import { recheckStore } from "@/lib/store-verification/recheck";
import { packOf } from "@/lib/trade-packs";

const no = (text: string): DeedReply => ({ done: null, asks: [], problems: [text] });
const UNREADABLE = "Não entendi essa mudança. Escreva de novo.";

/** Faz na loja da sessão, como as telas de produto, agenda e Minha loja, e atualiza as mesmas páginas que elas */
async function run(pick: Parameters<typeof runDeeds>[1]): Promise<DeedReply> {
  const { store } = await requireMerchant();
  const adds = typeof pick !== "function" && pick.some((d) => d.kind === "add");
  const max = adds ? (await getStoreLimits(store.id)).maxProducts : null;
  const { touched, ...reply } = await runDeeds(store.id, pick, { max, full: max == null ? "" : productLimitMessage(max, await isAndroidApp()) });
  if (!reply.done) return reply;

  // o horário e o texto aparecem no menu e na vitrine
  if (touched.store) {
    revalidatePath("/painel", "layout");
    revalidatePath("/");
    // o texto que o cliente lê passa pela mesma reconferência da tela Minha loja
    const now = await db.store.findUnique({ where: { id: store.id }, select: { description: true } });
    if (now) await recheckStore(store, { ...store, ...now });
  }
  if (touched.agenda) revalidatePath("/painel/agenda");
  refreshProductPages(store.slug);
  alertBackInStockLater(touched.back);
  // "aumenta tudo 10%" não gasta uma leitura da IA por item: a tela Conferir itens olha os duvidosos de uma vez
  if (touched.items.length <= MAX_DEEDS) for (const id of touched.items) await afterItemSaved(store, id, false);
  return reply;
}

/** Ordem lida na conversa ou o toque numa opção da pergunta. Texto da loja e desbloqueio não entram por aqui */
export async function doDeeds(raw: unknown): Promise<DeedReply> {
  const deeds = parseDeeds(raw);
  return deeds && deeds.every((d) => d.kind !== "about" && d.kind !== "open") ? run(deeds) : no(UNREADABLE);
}

/** "Desfazer": as ordens contrárias que doDeeds devolveu. O texto da loja só volta a ficar vazio */
export async function undoDeeds(raw: unknown): Promise<DeedReply> {
  const deeds = parseDeeds(raw);
  return deeds && deeds.every((d) => d.kind !== "add" && d.kind !== "close" && (d.kind !== "about" || !d.to.trim())) ? run(deeds) : no(UNREADABLE);
}

/** "Fazer tudo": a lista é refeita aqui, e só vale o que a pessoa viu */
export async function doReady(raw: unknown): Promise<DeedReply> {
  const seen = parseDeeds(raw);
  if (!seen) return no(UNREADABLE);
  const wanted = new Set(seen.map((d) => JSON.stringify(d)));
  const reply = await run((about, place) => readyDeeds(place, packOf(about)).filter((d) => wanted.has(JSON.stringify(d))));
  return reply.done || reply.problems.length ? reply : no("Sua loja mudou. Atualize a página para ver a lista nova.");
}
