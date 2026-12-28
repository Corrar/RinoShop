import { createLocalStore } from "@/components/site/cart/local-store";
import type { Guide } from "./guide";

/* A voz do próprio aparelho. Fala só manobra e chegada */

/** a pessoa ligou a voz aqui; começa desligada */
export const soundStore = createLocalStore<boolean>("vt-entrega-voz", false, (v) => (typeof v === "boolean" ? v : null));

const FAR_M = 200;
const NEAR_M = 35;
const HERE_M = 40;

/** Só voz que mora no aparelho: as de internet mandariam o nome da rua para fora */
export const pickVoice = (voices: SpeechSynthesisVoice[]) => voices.find((v) => v.localService && /^pt[-_]br$/i.test(v.lang)) ?? null;

export function createSpeaker(say: (text: string) => void) {
  let path = "";
  const said = new Set<string>();
  const once = (key: string, text: string) => {
    if (said.has(key)) return;
    said.add(key);
    say(`${text.charAt(0).toUpperCase()}${text.slice(1)}.`);
  };
  return {
    tell(now: string, g: Guide | null) {
      if (path !== now) said.clear();
      path = now;
      if (!g?.turn) return;
      if (g.turn === "arrive") return g.meters <= HERE_M ? once(`${g.index}`, g.speech) : undefined;
      if (g.meters <= NEAR_M) return once(`${g.index} já`, g.speech);
      // perto demais do aviso da hora, o de antes só atropela
      if (g.meters <= FAR_M && g.meters > NEAR_M * 2.5) once(`${g.index} antes`, `em ${Math.round(g.meters / 50) * 50} metros, ${g.speech}`);
    },
  };
}
