import { LIMITS, cleanConfig, withPaper, type PrinterConfig } from "./config";

/**
 * "Saiu certo?": pelo que a loja viu no papel, qual é a próxima coisa a tentar. A impressora barata não conta
 * o que está errado com ela, e quem está no balcão não tem de saber o que é ESC/POS, dpi ou velocidade.
 */

export const SYMPTOMS = [
  { key: "symbols", label: "Letras e símbolos sem sentido" },
  { key: "cut", label: "Faltou um pedaço dos lados" },
  { key: "small", label: "Saiu pequeno, sobrando papel" },
  { key: "blank", label: "O papel saiu em branco" },
  { key: "nothing", label: "Não saiu nada" },
] as const;
export type Symptom = (typeof SYMPTOMS)[number]["key"];

/** `why`: a resposta que levou a ele */
export type Setup = { config: PrinterConfig; baud: number; why?: Symptom };
/** `setup` vem quando há o que mudar; sem ele, `say` é o que a loja precisa conferir */
export type Fix = { setup?: Setup; say: string };

/**
 * Impressora do computador: quem fala com ela é o driver. Daqui só se muda o tamanho da folha; o resto se confere no
 * Windows, uma vez por resposta.
 */
export function systemFix(symptom: Symptom, tried: readonly Setup[], checked: readonly Symptom[] = []): Fix | null {
  if (symptom === "cut") return nextFix("cut", tried, false);
  const now = tried[tried.length - 1];
  if (symptom === "small" && now.config.kind === "roll" && now.config.width < 80) return nextFix("small", tried, false);
  if (checked.includes(symptom)) return null;
  if (symptom === "small") return { say: `No Windows, abra as preferências da impressora e escolha o papel dela (${now.config.kind === "roll" ? `${now.config.width} mm` : `${now.config.width} × ${now.config.height} mm`}). Depois tente de novo.` };
  if (symptom === "blank") return { say: "O papel térmico só imprime de um lado. Tire o rolo, vire e tente de novo." };
  if (symptom === "symbols") return { say: "O driver instalado não é o desta impressora. Baixe o do modelo dela, instale e tente de novo." };
  return { say: "No Windows, abra Impressoras e veja se ela está ligada e como padrão. Imprima por lá a página de teste: se não sair, o problema é no cabo ou no driver." };
}

/** as mais usadas primeiro */
const BAUD_ORDER = [115200, 9600, 19200, 38400, 57600];
const keyOf = ({ config: c, baud }: Setup) => [c.lang, baud, c.width, c.margin, c.dpi].join();

/** margem que cabe na cabeça de 512 pontos, comum nas de 80 mm mais simples */
const MARGIN_512 = 8;

/**
 * `tried`: tudo que já foi impresso, em ordem; a última é como está agora. `cable`: porta serial de verdade, em que a
 * velocidade conta. `checked`: para quais respostas a loja já recebeu a orientação. Antes dela, "não saiu nada" não
 * troca o comando: numa impressora de cupom que só estava sem papel, o outro comando sai como um monte de letras.
 */
export function nextFix(symptom: Symptom, tried: readonly Setup[], cable: boolean, checked: readonly Symptom[] = []): Fix | null {
  const now = tried[tried.length - 1];
  const { config: c } = now;
  if (symptom === "blank" && !checked.includes("blank")) return { say: "O papel térmico só imprime de um lado. Tire o rolo, vire e tente de novo." };
  if (symptom === "nothing" && !checked.includes("nothing")) return { say: "Veja se ela tem papel, se a tampa está bem fechada e se não há luz piscando. Confira também se é esta a impressora que você escolheu." };

  // trocou porque não saía nada, e o outro comando virou letra: o de antes era o certo, faltava papel ou tampa
  if (symptom === "symbols" && c.lang !== tried[0].config.lang && (now.why === "nothing" || now.why === "blank")) return { setup: { ...tried[0], why: "symbols" }, say: "Voltamos ao comando de antes. Confira de novo o papel e a tampa." };

  const options: Required<Fix>[] = [];
  const add = (config: PrinterConfig, say: string, baud = now.baud) => options.push({ setup: { config: cleanConfig(config), baud, why: symptom }, say });
  if (symptom === "symbols" || symptom === "nothing" || symptom === "blank") {
    // depois de trocar o comando não recomeça as velocidades: seriam dez papéis perdidos
    if (cable && c.lang === tried[0].config.lang) for (const baud of BAUD_ORDER) add(c, "Mudamos a velocidade da porta.", baud);
    add({ ...c, lang: c.lang === "escpos" ? "tspl" : "escpos" }, "Trocamos o tipo de comando da impressora.", tried[0].baud);
  }
  if (symptom === "cut") {
    if (c.kind === "roll" && c.width === 80 && c.margin < MARGIN_512) add({ ...c, margin: MARGIN_512 }, "Aumentamos a margem.");
    if (c.kind === "roll" && c.width >= 80) add(withPaper(c, "roll", 58), "Ajustamos para papel de 58 mm.");
    else if (c.margin + 2 <= LIMITS.margin[1]) add({ ...c, margin: c.margin + 2 }, "Aumentamos a margem.");
  }
  if (symptom === "small") {
    if (c.kind === "roll" && c.width < 80) add(withPaper(c, "roll", 80), "Ajustamos para papel de 80 mm.");
    else add({ ...c, dpi: 300 }, "Ajustamos para impressora de 300 dpi.");
  }
  const seen = new Set(tried.map(keyOf));
  return options.find((o) => !seen.has(keyOf(o.setup))) ?? null;
}
