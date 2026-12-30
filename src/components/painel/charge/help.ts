import type { Way } from "./course";

/* "Não sei, me ajude a escolher": até 3 perguntas simples, uma por vez, que levam a um jeito de cobrar. */

export type HelpAnswer = { label: string; text?: string; go: Way | "next" };
export type HelpStep = { ask: string; hint: string; answers: readonly HelpAnswer[] };

export const HELP: readonly HelpStep[] = [
  {
    ask: "Você sabe o preço antes de falar com o cliente?",
    hint: "Pense no pedido mais comum deste item.",
    answers: [
      { label: "Sim, o preço é certo", go: "next" },
      { label: "Só o valor mínimo", text: "O final depende do que o cliente quer", go: "from" },
      { label: "Não, depende de cada pedido", text: "Eu vejo o que ele precisa e mando o valor", go: "quote" },
    ],
  },
  {
    ask: "Você cobra pelo peso, pela medida ou pelo tempo?",
    hint: "Como o quilo do bolo, o metro do tecido ou a hora do trabalho.",
    answers: [
      { label: "Sim", text: "Quanto mais o cliente leva, mais paga", go: "measure" },
      { label: "Não", go: "next" },
    ],
  },
  {
    ask: "Você vende em quantidades prontas?",
    hint: "Como meio cento, cento, kit com 3 ou pacote de sessões.",
    answers: [
      { label: "Sim", text: "Cada quantidade tem um preço", go: "qty" },
      { label: "Não, é um preço só", go: "fixed" },
    ],
  },
];

/** Quem presta serviço não vende bolo nem cento: as mesmas perguntas, com as palavras dele */
export const SERVICE_HELP: readonly HelpStep[] = [
  { ...HELP[0], hint: "Pense no atendimento mais comum deste serviço." },
  { ...HELP[1], ask: "Você cobra pelo tempo ou pela medida?", hint: "Como a hora, a diária ou o metro quadrado.", answers: [{ ...HELP[1].answers[0], text: "Quanto mais o cliente precisa, mais paga" }, ...HELP[1].answers.slice(1)] },
  { ...HELP[2], ask: "Você tem pacotes prontos?", hint: "Como 4 ou 10 sessões, cada pacote com o seu preço.", answers: [{ ...HELP[2].answers[0], text: "Cada pacote tem um preço" }, ...HELP[2].answers.slice(1)] },
];
