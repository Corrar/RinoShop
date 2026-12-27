/**
 * Espera que não atrasa com a janela escondida. Com outra janela por cima há mais de 5 minutos, o Chrome e o Edge só
 * deixam os relógios da página tocarem uma vez por minuto, e o pedido novo demoraria para aparecer e para sair na
 * impressora. O relógio de um worker não tem esse limite.
 */
let worker: Worker | null | undefined;
let next = 0;
const waiting = new Map<number, () => void>();

function clock(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL("./steady.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<number>) => waiting.get(e.data)?.();
    // não abriu: o relógio comum, que corre junto, dá conta
    worker.onerror = () => (worker = null);
  } catch {
    worker = null;
  }
  return worker;
}

/** Como `setTimeout`, e devolve a função que cancela */
export function steadyTimeout(f: () => void, ms: number): () => void {
  const id = ++next;
  const cancel = () => {
    waiting.delete(id);
    window.clearTimeout(own);
  };
  const go = () => {
    cancel();
    f();
  };
  const own = window.setTimeout(go, ms);
  waiting.set(id, go);
  clock()?.postMessage({ id, ms });
  return cancel;
}
