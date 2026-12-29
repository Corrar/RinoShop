/** Toque de pedido novo: três vezes no máximo, e só enquanto ninguém mexeu na tela. Pilotando, uma vez só */

const EVERY_MS = 10_000;
const TIMES = 3;

/** `first`: os pedidos que já estavam na tela quando ela abriu */
export function createRinger(first: string[], ring: () => void) {
  let seen = first;
  let left = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let waiting: string[] = [];
  const hush = () => {
    clearTimeout(timer);
    left = 0;
    waiting = [];
  };
  const play = () => {
    ring();
    if (--left > 0) timer = setTimeout(play, EVERY_MS);
  };
  return {
    hush,
    see(ids: string[], riding: boolean) {
      const fresh = ids.filter((id) => !seen.includes(id));
      seen = ids;
      waiting = waiting.filter((id) => ids.includes(id));
      if (fresh.length) {
        clearTimeout(timer);
        waiting = [...waiting, ...fresh];
        left = riding ? 1 : TIMES;
        play();
      } else if (!waiting.length || riding) hush();
    },
  };
}
