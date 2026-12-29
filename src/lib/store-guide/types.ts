import type { ChargeTrade } from "@/lib/charge-mode";
import type { ItemAnswers, ItemAsk, ItemFix } from "@/lib/item-check/types";
import type { PortfolioKind } from "@/lib/portfolio";
import type { ServiceKind } from "@/lib/service-kinds";

/* ==========================================================================
   O Assistente do lojista: ouve o que a loja faz e sugere como cadastrar ou
   mostrar o trabalho. Aqui ficam só os formatos que todas as partes usam.
   Desenho: docs/superpowers/specs/2026-12-29-assistente-do-lojista-design.md

   O caminho:
   1. a tela manda GuideTalk (a história e o que já foi respondido);
   2. a IA (agent.ts) ou as regras (local.ts) devolvem GuidePlan. clean.ts
      confere a resposta da IA: preço, sabor e quantidade só se a loja escreveu;
   3. a pessoa completa os `asks` de cada item e marca o que quer;
   4. a ação do servidor recebe GuidePick[] e grava com completeFix + fixProduct.
   ========================================================================== */

/** Uma rodada: a pergunta do assistente e a resposta. `question` vazia = pedido livre ("Mudar alguma coisa") */
export type GuideTurn = { question: string; answer: string };
export type GuideTalk = { story: string; turns: GuideTurn[] };

/** Pergunta que muda a sugestão. A pessoa toca numa opção ou escreve */
export type GuideAsk = { id: string; question: string; options: string[] };

/** Um item pronto para conferir. Só tem o que a loja escreveu: o que falta vira `asks` */
export type GuideItem = {
  /** único no plano */
  id: string;
  name: string;
  description: string;
  section: string;
  /** uma frase: por que este jeito de cobrar combina */
  why: string;
  fix: ItemFix;
  asks: ItemAsk[];
  /** serviço: duração em minutos, só se a loja disse (15 a 480, de 15 em 15) */
  minutes: number | null;
  /** sob encomenda: prazo em dias, só se a loja disse (1 a 60) */
  leadDays: number | null;
  /** já existe um item com este nome na loja: aparece desmarcado e não é gravado */
  exists: boolean;
};

/** Ideia de trabalho para fotografar em "Trabalhos realizados" */
export type GuideWork = { title: string; kind: PortfolioKind; tip: string };

/** Telas do painel para onde o assistente pode mandar. O endereço e o texto do botão ficam em steps.ts */
export const GUIDE_STEPS = ["works", "agenda", "course", "vehicles", "read-menu", "on-request", "delivery", "hours", "addons", "deals"] as const;
export type GuideStepId = (typeof GUIDE_STEPS)[number];
export type GuideStep = { id: GuideStepId; /** uma frase: por que serve para este caso */ why: string };

/** O caminho principal deste caso: decide o que vem primeiro na tela */
export const GUIDE_LEADS = ["items", "works", "course", "vehicles", "on-request"] as const;
export type GuideLead = (typeof GUIDE_LEADS)[number];

export type GuidePlan = {
  /** o que foi entendido, em uma frase ("Você faz bolos por encomenda e vende fatias na sexta.") */
  heard: string;
  lead: GuideLead;
  /** a sugestão e o motivo, em até 3 frases curtas */
  advice: string;
  /** vazio = não falta nada que mude a sugestão */
  asks: GuideAsk[];
  items: GuideItem[];
  works: GuideWork[];
  steps: GuideStep[];
  /** a pessoa contou que presta serviço, mas a loja não atende como serviço: a tela oferece ligar (nunca liga sozinha). Os itens já vêm montados neste ramo */
  asService: ServiceKind | null;
  /** ai = a IA leu; rules = regras locais (a tela não diz que "entendeu", diz que montou um começo) */
  source: "ai" | "rules";
};
/** Não deu para sugerir (texto sem relação, proibido): a mensagem vai para a tela */
export type GuideNothing = { nothing: true; message: string };
export type GuideReply = GuidePlan | GuideNothing;

/** O que se sabe da loja. Vai do servidor para as regras e para a IA; sem nome de loja nem de pessoa */
export type GuideStore = {
  trade: ChargeTrade;
  /** nome da categoria ("Beleza") */
  category: string;
  /** a loja já atende como serviço */
  service: boolean;
  /** ramo de saúde: sem antes e depois */
  health: boolean;
  sellsVehicles: boolean;
  /** nomes dos itens que já existem, até MAX_GUIDE_KNOWN */
  existing: string[];
  sections: string[];
};

/** Um item que a pessoa marcou, com o que ela completou na tela */
export type GuidePick = { name: string; description: string; section: string; fix: ItemFix; asks: ItemAsk[]; answers: ItemAnswers; minutes: number | null; leadDays: number | null };
/** `asService`: a pessoa marcou "ligar atendimento de serviço" na tela */
export type GuideSave = { picks: GuidePick[]; asService: ServiceKind | null };
/** `errors`: por posição do item em `picks`, o erro de cada campo (chave de ItemAsk, ou "name") */
export type GuideSaved = { ok: true; added: number; skipped: string[] } | { ok: false; message: string; errors?: Record<number, Record<string, string>> };
