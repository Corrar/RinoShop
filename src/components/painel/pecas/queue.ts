/** Fotos subindo aos poucos: `size` por vez, e uma que falha não para as outras. */

type Options<J, R> = {
  size: number;
  run: (job: J, key: string) => Promise<R>;
  onStart?: (key: string) => void;
  onDone: (key: string, result: R) => void;
  /** true = não adianta tentar as que esperam (limite de envios, sessão vencida): param junto */
  onFail: (key: string, error: unknown) => boolean;
};

export function uploadQueue<J, R>({ size, run, onStart, onDone, onFail }: Options<J, R>) {
  const waiting = new Map<string, J>();
  // a marca separa o envio de agora do que a pessoa tirou e pôs de novo
  const running = new Map<string, symbol>();
  let busy = 0;

  function next() {
    while (busy < size) {
      const [job] = waiting;
      if (!job) return;
      const [key, work] = job;
      waiting.delete(key);
      const mark = Symbol(key);
      running.set(key, mark);
      busy++;
      onStart?.(key);
      const mine = () => running.get(key) === mark && running.delete(key);
      run(work, key)
        .then(
          (r) => void (mine() && onDone(key, r)),
          (e) => {
            if (!mine() || !onFail(key, e)) return;
            const rest = [...waiting.keys()];
            waiting.clear();
            for (const k of rest) onFail(k, e);
          },
        )
        .finally(() => {
          busy--;
          next();
        });
    }
  }

  return {
    add(key: string, job: J) {
      waiting.set(key, job);
      next();
    },
    /** saiu da lista: não sobe mais, e o que já estava subindo é ignorado */
    drop(key: string) {
      waiting.delete(key);
      running.delete(key);
    },
    /** na fila ou subindo */
    has: (key: string) => waiting.has(key) || running.has(key),
  };
}
