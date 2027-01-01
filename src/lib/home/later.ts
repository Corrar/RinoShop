/**
 * Concluir não tem volta no servidor (selo de fidelidade, prêmio de quem indicou, aviso ao cliente). Por isso o
 * toque segura o envio pelo tempo do aviso com "Desfazer". Fora do React: trocar de tela não perde o que falta.
 */
type Job = { run: () => Promise<boolean>; timer: ReturnType<typeof setTimeout> };

const jobs = new Map<string, Job>();
let held: ReadonlySet<string> = new Set();
const listeners = new Set<() => void>();
let watching = false;
/** enviados que ainda não responderam */
let flying = 0;
/** tempo de a página voltar com a situação nova. Depois disso a marca sai: um pedido que o entregador devolve volta com botão */
const SETTLE_MS = 30_000;

const mark = (key: string, on: boolean) => {
  const next = new Set(held);
  if (on) next.add(key);
  else next.delete(key);
  held = next;
  listeners.forEach((l) => l());
};

/** resolvidas na tela: esperando o envio, ou já enviadas e a página ainda não voltou */
export const heldKeys = () => held;
export const onHeld = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

function send(key: string) {
  const job = jobs.get(key);
  if (!job) return;
  clearTimeout(job.timer);
  jobs.delete(key);
  // não deu: a linha volta, com o botão
  flying++;
  void job
    .run()
    .then((ok) => (ok ? void setTimeout(() => jobs.has(key) || mark(key, false), SETTLE_MS) : mark(key, false)), () => mark(key, false))
    .finally(() => flying--);
}

export const flushLater = () => [...jobs.keys()].forEach(send);

/** o aviso com Desfazer dura 8 s (toast.tsx) */
export function later(key: string, run: Job["run"], wait = 8000) {
  // só o último aviso tem Desfazer: o de antes já está decidido
  flushLater();
  jobs.set(key, { run, timer: setTimeout(() => send(key), wait) });
  mark(key, true);
  if (watching || typeof document === "undefined") return;
  watching = true;
  // foi para o WhatsApp ou fechou o app: o que falta vai agora
  document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flushLater());
  // recarregar ou fechar cortaria o envio no meio: manda agora e o navegador pergunta antes de sair
  window.addEventListener("beforeunload", (e) => {
    if (!jobs.size && !flying) return;
    flushLater();
    e.preventDefault();
  });
}

/** false = já tinha ido */
export function undoLater(key: string): boolean {
  const job = jobs.get(key);
  if (!job) return false;
  clearTimeout(job.timer);
  jobs.delete(key);
  mark(key, false);
  return true;
}
