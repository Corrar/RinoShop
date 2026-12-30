import type { ChargeMode, ChargeTrade } from "@/lib/charge-mode";
import type { ItemAnswers, ItemAsk, ItemFix } from "@/lib/item-check/types";
import type { Monthly } from "@/lib/monthly";
import type { PortfolioKind } from "@/lib/portfolio";
import type { ServiceKind } from "@/lib/service-kinds";
import type { MonthWays } from "@/lib/trade-fill";
import type { PackId } from "@/lib/trade-packs";
import type { Deed, DeedRead } from "./deeds/types";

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
/** Um item da sugestão que está na tela, já com o que a pessoa digitou. `on` false = ela desmarcou */
export type GuideBeforeItem = { name: string; description: string; section: string; fix: ItemFix; minutes: number | null; leadDays: number | null; /** como em GuideItem */ returnDays?: number | null; common?: boolean; monthly?: Monthly | null; on: boolean };
/** A sugestão que está na tela na hora do pedido: quem muda parte dela, em vez de refazer do zero */
export type GuideBefore = { lead: GuideLead; items: GuideBeforeItem[]; works: string[]; steps: GuideStepId[] };
/** `before` só vai quando já existe uma sugestão na tela. O servidor confere o formato antes de usar */
export type GuideTalk = { story: string; turns: GuideTurn[]; before?: GuideBefore | null };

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
  /** serviço: em quantos dias o cliente costuma voltar (RETURN_DAYS) */
  returnDays?: number | null;
  /** o tempo ou a volta são o costume da profissão, não o que a loja disse: a tela deixa mudar ali mesmo */
  common?: boolean;
  /** serviço por mês: os `packs` do conserto são as durações, com `units` = meses. Ver months.ts */
  monthly?: Monthly | null;
  /** a profissão costuma ter, mas a pessoa não falou dele: vem desmarcado */
  off?: boolean;
  /** já existe um item com este nome na loja: aparece desmarcado e não é gravado */
  exists: boolean;
  /** id do item que já existe, para abrir a edição; null = não existe */
  existsId: string | null;
  /** já existe e ela escreveu outro preço: o que dá para mudar ali mesmo (known-item.ts) */
  change?: ItemChange | null;
};
/** `deeds` ausente = este preço só muda na tela do item */
export type ItemChange = { label: string; /** "Você escreveu 1 mês R$ 250,00." */ text: string; /** "Hoje: R$ 180,00." */ now: string; deeds?: Deed[] };

/** Ideia de trabalho para fotografar em "Trabalhos realizados". `shots`: até 3 fotos para tirar; `text`: legenda pronta, só com o que a pessoa contou ("" = sem) */
export type GuideWork = { title: string; kind: PortfolioKind; tip: string; shots: string[]; text: string };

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
/** Resposta a uma dúvida ou problema. `topics`: ids de topics.ts, o mais importante primeiro (o botão de cada um leva à tela) */
export type GuideAnswer = {
  /** até 4 frases; "" = nenhum assunto serviu com certeza, a tela mostra os `topics` para tocar */
  answer: string;
  topics: string[];
  /** oferecer o suporte: nada serviu, ou é um problema que a pessoa não resolve sozinha */
  support: boolean;
  source: "ai" | "rules";
};
/** A pessoa mandou mudar o que já está na loja ("muda a consulta para 200"): a tela faz na hora e mostra o cartão */
export type GuideDeeds = { orders: DeedRead; source: "ai" | "rules" };
export type GuideReply = GuidePlan | GuideNothing | GuideAnswer | GuideDeeds;
export const isAnswer = (r: GuideReply): r is GuideAnswer => "answer" in r;
export const isDeeds = (r: GuideReply): r is GuideDeeds => "orders" in r;

/** O que se sabe da loja. Vai do servidor para as regras e para a IA; sem nome de loja nem de pessoa */
export type GuideStore = {
  trade: ChargeTrade;
  /** nome da categoria ("Beleza") */
  category: string;
  /** a profissão (trade-packs), quando a loja deixa clara; null ou ausente = vale o ramo */
  pack?: PackId | null;
  /** a loja já atende como serviço */
  service: boolean;
  /** ramo de saúde: sem antes e depois */
  health: boolean;
  /** atende saúde (discreetStore): o que fala de uma pessoa não vai para a IA */
  discreet?: boolean;
  /** tem a área de pacientes no painel */
  clients?: boolean;
  /** os jeitos de cobrar por mês que o cadastro desta loja mostra; ausente = a loja ainda não atende como serviço */
  month?: MonthWays;
  sellsVehicles: boolean;
  /** nomes dos itens que já existem, até MAX_GUIDE_KNOWN */
  existing: string[];
  /** ids dos itens de `existing`, na mesma ordem (não vão para a IA) */
  existingIds: string[];
  /** jeito de cobrar de cada item de `existing`, na mesma ordem: a sugestão segue o que a loja já usa */
  charges?: ChargeMode[];
  /** pedidos que esta loja pode fazer agora ("Mude Consulta para R$ 200"), para quando ninguém entendeu a frase */
  examples?: string[];
  sections: string[];
};

/** Um item que a pessoa marcou, com o que ela completou na tela */
export type GuidePick = { name: string; description: string; section: string; fix: ItemFix; asks: ItemAsk[]; answers: ItemAnswers; minutes: number | null; leadDays: number | null; returnDays?: number | null; monthly?: Monthly | null };
/** `asService`: a pessoa marcou "ligar atendimento de serviço" na tela */
export type GuideSave = { picks: GuidePick[]; asService: ServiceKind | null };
/** `errors`: por posição do item em `picks`, o erro de cada campo (chave de ItemAsk, ou "name") */
export type GuideSaved = { ok: true; added: number; skipped: string[] } | { ok: false; message: string; errors?: Record<number, Record<string, string>> };
