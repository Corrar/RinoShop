import "server-only";
import { loadFacts } from "./facts-server";
import type { PieceFacts } from "./types";

/** a sugestão é um extra: a página não espera mais do que isto por ela */
const WAIT_MS = 1_500;
/** Os fatos para escolher a sugestão, em Peças e no Início; [] = falhou ou demorou, e a página abre sem ela */
export async function factsInTime(store: { id: string }, now?: Date): Promise<PieceFacts[]> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<PieceFacts[]>((done) => (timer = setTimeout(done, WAIT_MS, [])));
  const facts = loadFacts(store, now).catch((e): PieceFacts[] => {
    console.error("[ajudante] fatos das peças", e);
    return [];
  });
  return Promise.race([facts, late]).finally(() => clearTimeout(timer));
}
