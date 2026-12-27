"use client";

import { createLocalStore, type LocalStore } from "@/components/site/cart/local-store";
import { AUTO_OFF, addPrinted, cleanAuto, cleanPrinted, type AutoState } from "@/lib/printer/auto";
import { DEFAULT_CONFIG, cleanConfig, type PrinterConfig } from "@/lib/printer/config";
import type { BoardOrder } from "@/lib/orders";
import type { TicketOrder, TicketStore } from "@/lib/printer/ticket";
import { PrinterError, printerNow, printerSettled, printerTurn, restorePrinter, sendToPrinter, type Job } from "./device";
import { orderBytes, orderSheets } from "./render";

/* Escolhas da impressora guardadas neste aparelho, por loja */

type Stores = { config: LocalStore<PrinterConfig>; auto: LocalStore<AutoState>; printed: LocalStore<string[]>; half: LocalStore<string[]> };
const bySlug = new Map<string, Stores>();

export function printerStores(slug: string): Stores {
  let s = bySlug.get(slug);
  if (!s) {
    s = {
      config: createLocalStore(`vitraa:impressora:papel:${slug}`, DEFAULT_CONFIG, cleanConfig),
      auto: createLocalStore(`vitraa:impressora:auto:${slug}`, AUTO_OFF, cleanAuto),
      printed: createLocalStore<string[]>(`vitraa:impressora:saiu:${slug}`, [], cleanPrinted),
      // começou a sair e não terminou (acabou o papel, a página fechou): só a loja sabe se precisa sair de novo
      half: createLocalStore<string[]>(`vitraa:impressora:metade:${slug}`, [], cleanPrinted),
    };
    bySlug.set(slug, s);
  }
  return s;
}

/** O pedido do jeito que a impressora deste aparelho recebe */
export async function orderJob(o: TicketOrder, c: PrinterConfig, store: TicketStore): Promise<Job | null> {
  await restorePrinter();
  return printerNow().via === "system" ? orderSheets(o, c, store) : orderBytes(o, c, store);
}

const flying = new Map<string, Promise<boolean>>();

/**
 * Imprime e anota que saiu (a automática não repete). false = nenhuma via se aplica a este pedido.
 * `force`: a loja viu o aviso de papel ou tampa e mandou imprimir assim mesmo.
 * O mesmo pedido pedido duas vezes ao mesmo tempo (botão e automática) sai uma vez só.
 */
export async function printOrder(slug: string, o: BoardOrder, store: TicketStore, auto = false, force = false): Promise<boolean> {
  const key = `${slug}:${o.id}`;
  const same = flying.get(key);
  if (same && (await same.catch(() => false))) return true;
  const job = print(slug, o, store, auto, force);
  flying.set(key, job);
  try {
    return await job;
  } finally {
    if (flying.get(key) === job) flying.delete(key);
  }
}

export const NEEDS_SHORTCUT = "Para sair sozinho, abra o painel pelo atalho do Vitraa, ou instale o Vitraa Impressora na tela Impressora.";

async function print(slug: string, o: BoardOrder, store: TicketStore, auto: boolean, force: boolean, again = false): Promise<boolean> {
  const { config, printed, half } = printerStores(slug);
  const unmark = () => half.set((list) => list.filter((id) => id !== o.id));
  // sem o atalho do Windows abriria uma janela, prendendo o painel: a automática deixa o pedido esperando a loja tocar.
  // Aqui, e não só em quem chama, porque a impressora pode ter sido trocada com o pedido na fila
  if (auto && !force && !printerNow().alone) throw new PrinterError(NEEDS_SHORTCUT);
  const settle = () => {
    printed.set((list) => addPrinted(list, o.id));
    if (half.get().includes(o.id)) unmark();
  };
  const turn = printerTurn();
  const job = await orderJob(o, config.get(), store);
  if (!job) {
    // automática: retirada numa loja que só imprime a via do entregador, por exemplo. Não há o que esperar
    if (auto) settle();
    return false;
  }
  // a janela do Windows não conta se a pessoa imprimiu ou cancelou: o quadro pergunta. Sem a automática, ninguém perguntaria
  const done = () => {
    if (printerNow().alone || !printerStores(slug).auto.get().on) settle();
  };
  // marca antes do primeiro byte, e não no erro: se a página recarregar no meio, ninguém roda o erro
  let marked = false;
  const begin = () => {
    if (half.get().includes(o.id)) return;
    marked = true;
    half.set((list) => addPrinted(list, o.id));
  };
  try {
    await sendToPrinter(job, { turn, force, skip: auto ? () => printed.get().includes(o.id) || half.get().includes(o.id) : undefined, begin, done });
  } catch (e) {
    // nada saiu: volta para a fila sem perguntar (a pergunta que já existia continua)
    if (marked && !(e instanceof PrinterError && e.partial)) unmark();
    // trocaram a impressora antes de sair: monta de novo, no papel da nova
    if (e instanceof PrinterError && e.swapped && !again) {
      await printerSettled();
      return print(slug, o, store, auto, force, true);
    }
    throw e;
  }
  return true;
}

/** Uma aba por vez imprime sozinha */
export const autoLock = (slug: string) => `vitraa-impressora-auto:${slug}`;

/**
 * Teste aberto com a impressora ainda sem conferir: a automática espera, em todas as abas. O ajuste que acabou de
 * falhar sairia como símbolos, e o pedido contaria como impresso. A trava cai sozinha se a página fechar.
 */
export function holdAuto(slug: string): () => void {
  let free = () => {};
  const held = new Promise<void>((ok) => (free = ok));
  navigator.locks?.request(autoLock(slug), () => held).catch(() => {});
  return free;
}

/** A loja conferiu que o pedido que parou no meio já saiu */
export function markPrinted(slug: string, ids: readonly string[]) {
  const { printed, half } = printerStores(slug);
  printed.set((list) => ids.reduce(addPrinted, list));
  half.set((list) => list.filter((id) => !ids.includes(id)));
}

/* o quadro de pedidos já busca a lista: a impressão automática aproveita, sem consultar de novo */
type Feed = (slug: string, orders: BoardOrder[]) => void;
const feeds = new Set<Feed>();
const latest = new Map<string, BoardOrder[]>();
export function feedOrders(slug: string, orders: BoardOrder[]) {
  latest.set(slug, orders);
  feeds.forEach((f) => f(slug, orders));
  // saiu do quadro (ou a lista mudou): esta não vale mais
  return () => void latest.delete(slug);
}
export function onOrders(f: Feed) {
  feeds.add(f);
  latest.forEach((orders, slug) => f(slug, orders));
  return () => void feeds.delete(f);
}
