/* Um leitor de GPS só para a página: o mapa e o envio ao cliente dividem o mesmo observador, e a bateria também.
   A última leitura vive na memória, e só enquanto alguém está lendo. */

/** `heading`: graus a partir do norte; `speed`: metros por segundo; null = o aparelho não informa. `at`: hora da leitura, em ms */
export type Reading = { lat: number; lng: number; accuracy: number; heading: number | null; speed: number | null; at: number };
type Reader = { ok: (r: Reading) => void; fail: (code: number) => void };

/** quem entra depois recebe a última leitura, se for mais nova que isto */
const FRESH_MS = 10_000;
/** ao abrir, uma leitura guardada pelo celular há menos que isto ainda serve */
const RECENT_MS = 30_000;
const DENIED = 1;
const WAIT = { enableHighAccuracy: true, timeout: 20_000 };

const known = (n: number | null | undefined) => (typeof n === "number" && Number.isFinite(n) ? n : null);
/** `skew`: quanto o relógio do celular está adiantado em relação à hora que o GPS dá */
function read({ coords: c, timestamp }: GeolocationPosition, skew: number): Reading {
  const now = Date.now();
  // há aparelho que conta a hora de outro começo
  const at = Math.abs(now - timestamp) < 86_400_000 ? Math.min(timestamp + skew, now) : now;
  return { lat: c.latitude, lng: c.longitude, accuracy: c.accuracy, heading: known(c.heading), speed: known(c.speed), at };
}

export function createGps() {
  const readers = new Map<number, Reader>();
  let seq = 0;
  let native: number | null = null;
  let last: Reading | null = null;
  let count = 0;
  let allowed = false;
  /** a leitura única que está no ar */
  let asking: object | null = null;
  let skew = 0;

  function stop() {
    if (native !== null) navigator.geolocation.clearWatch(native);
    native = null;
    last = null;
    asking = null;
  }
  function tell(p: GeolocationPosition) {
    last = read(p, skew);
    count++;
    allowed = true;
    for (const r of [...readers.values()]) r.ok(last);
  }
  function start() {
    native = navigator.geolocation.watchPosition(
      tell,
      ({ code }) => {
        const all = [...readers.values()];
        if (code === DENIED) {
          allowed = false;
          readers.clear();
          stop();
        }
        for (const r of all) r.fail(code);
      },
      { ...WAIT, maximumAge: 1_000 },
    );
  }
  // navegador que não sabe dizer conta como "vai perguntar"; se já leu nesta página, a permissão está dada
  const permission = async () => (allowed ? "granted" : navigator.permissions?.query ? (await navigator.permissions.query({ name: "geolocation" })).state : "prompt");

  /** Moto parada: o observador pode não avisar nada. Uma leitura só, com a hora dela, para todos. Só com a permissão dada, para o celular não perguntar duas vezes */
  async function readNow(maximumAge: number) {
    if (asking) return;
    const mine = (asking = {});
    const done = () => {
      if (asking === mine) asking = null;
    };
    const seen = count;
    const state = await permission().catch(() => "prompt" as const);
    const askedAt = Date.now();
    // o observador falou antes, ou ninguém mais está lendo
    const late = () => asking !== mine || count !== seen;
    if (state !== "granted" || late()) return done();
    navigator.geolocation.getCurrentPosition(
      (p) => {
        // sem aceitar guardada, a leitura é de depois do pedido: se a hora dela diz outra coisa, é o relógio
        const now = Date.now();
        if (maximumAge === 0) skew = p.timestamp < askedAt - 1_000 && now - p.timestamp < 86_400_000 ? now - p.timestamp : 0;
        if (!late()) tell(p);
        done();
      },
      done, // o observador é quem conta os erros
      { ...WAIT, maximumAge },
    );
  }

  return {
    permission,
    watch(ok: Reader["ok"], fail: Reader["fail"]): number {
      const id = ++seq;
      const mine = { ok, fail };
      readers.set(id, mine);
      const recent = last;
      if (recent && Date.now() - recent.at <= FRESH_MS) queueMicrotask(() => readers.get(id) === mine && last === recent && ok(recent));
      else {
        if (native === null) start();
        void readNow(recent ? 0 : RECENT_MS);
      }
      return id;
    },
    /** uma leitura nova agora, quando o observador está quieto */
    fresh: () => void readNow(0),
    unwatch(id: number) {
      if (readers.delete(id) && !readers.size) stop();
    },
  };
}
export type Gps = ReturnType<typeof createGps>;

/** O leitor da página */
export const gps = createGps();
