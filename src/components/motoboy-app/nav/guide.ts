import type { RouteStep, Turn } from "@/lib/route-text";

/* A próxima manobra, em texto. Só o que o serviço de rotas disse: sem instrução boa, nada */

export type Target = "store" | "door";
export type Guide = {
  /** null = nenhuma manobra à frente, só a rua de agora */
  turn: Exclude<Turn, "unknown"> | null;
  /** metros até ela */
  meters: number;
  /** o que vai no cartão: a rua em que se entra, a ação, ou o destino */
  text: string;
  /** o que a voz diz: "vire à direita na Rua das Flores" */
  speech: string;
  /** a rua de agora */
  street: string | null;
  /** qual manobra é, neste trajeto */
  index: number;
};

const ACTION: Partial<Record<Turn, string>> = {
  "slight-left": "Mantenha-se à esquerda", left: "Vire à esquerda", "sharp-left": "Vire à esquerda", "slight-right": "Mantenha-se à direita", right: "Vire à direita", "sharp-right": "Vire à direita",
  "uturn-left": "Faça o retorno", "uturn-right": "Faça o retorno",
};
/** "na Rua das Flores", "no Beco do Sol", "em SP-425" */
const into = (street: string) => `${/^(rua|avenida|av\.?|alameda|travessa|estrada|rodovia|praça|viela|ladeira|via)\s/i.test(street) ? "na" : /^(beco|largo|viaduto|parque|caminho)\s/i.test(street) ? "no" : "em"} ${street}`;

function arrival(target: Target | null, exact: boolean): string {
  if (target === "store") return "Loja à frente";
  // achou só a rua: não promete a casa
  return exact ? "Casa do cliente à frente" : "Rua do cliente à frente";
}

/** `at`: metros já feitos do trajeto */
export function guideOf({ steps, at, target, exact }: { steps: RouteStep[]; at: number; target: Target | null; exact: boolean }): Guide | null {
  if (!steps.length) return null;
  const street = steps.findLast((s) => s.at <= at && s.turn !== "arrive")?.street ?? null;
  const index = steps.findIndex((s) => s.at >= at && (s.turn === "arrive" || s.turn === "roundabout" || s.turn === "unknown" || ACTION[s.turn]));
  const s = steps[index];
  if (!s || s.turn === "unknown") return street ? { turn: null, meters: 0, text: "", speech: "", street, index: -1 } : null;
  if (s.turn === "arrive") {
    const text = arrival(target, exact);
    return { turn: s.turn, meters: s.at - at, text, speech: text, street, index };
  }
  const action = s.turn === "roundabout" ? (s.exit ? `Rotatória, ${s.exit}ª saída` : "Entre na rotatória") : ACTION[s.turn]!;
  const said = action.charAt(0).toLowerCase() + action.slice(1);
  return { turn: s.turn, meters: s.at - at, text: (s.turn !== "roundabout" && s.street) || action, speech: s.turn === "roundabout" && s.exit ? `na rotatória, pegue a ${s.exit}ª saída` : s.street ? `${said} ${into(s.street)}` : said, street, index };
}

/** "Agora", "30 m", "150 m", "1,2 km" */
export function stepText(m: number): string {
  if (m < 15) return "Agora";
  const step = m >= 200 ? 50 : 10;
  const round = Math.round(m / step) * step;
  return round < 1000 ? `${round} m` : `${(Math.round(m / 100) / 10).toLocaleString("pt-BR")} km`;
}
