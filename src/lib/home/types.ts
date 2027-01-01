/**
 * Contrato dos blocos principais do Início. Cada bloco são dois arquivos:
 *
 *   src/lib/home/<nome>.ts                 loadX(ctx): Promise<Lead<XData>>   busca só o que o bloco mostra
 *   src/components/painel/home/<nome>.tsx  X({ data, ctx })                   desenha; só é chamado com `data`
 *
 * Quem preenche um bloco mexe só nesses dois arquivos (e nos testes dele). A página já esconde o que estiver
 * em `covers`, põe `cells` no cartão das vendas e usa os atalhos e títulos de lib/home-kit.ts.
 */
import type { AgendaDay } from "@/lib/agenda-blocks";
import type { requireMerchant } from "@/lib/auth";
import type { CellValues, Home } from "@/lib/home-kit";
import type { AttentionKey } from "@/lib/painel-attention";
import type { StoreZone } from "@/lib/store-zone";
import type { TradeKit } from "@/lib/trade-kits";
import type { TradePack } from "@/lib/trade-packs";

export type HomeCtx = {
  store: Awaited<ReturnType<typeof requireMerchant>>["store"];
  home: Home;
  kit: TradeKit;
  /** a profissão, para o único passo do dia vazio; null = não reconhecida */
  pack: TradePack | null;
  /** hora marcada funcionando: ligada e com horário de funcionamento. Sem isso a tela Agenda está desligada, salvo para quem tem fichas */
  timed: boolean;
  /** saúde ou farmácia. O que mostrar de cada pessoa quem diz é keepsSecret (home-kit), que inclui o advogado */
  discreet: boolean;
  /** app da Play Store: nada de anúncio pago nem cobrança */
  inApp: boolean;
  now: Date;
  /** hoje na cidade da loja, "AAAA-MM-DD" */
  today: string;
  tz: StoreZone;
  /** a agenda de hoje com hora, já pedida pela página (use esta, não busque de novo); null = loja sem hora marcada nem fichas */
  day: Promise<AgendaDay> | null;
};

/** O que o bloco já mostra e a página não repete: o cartão "Próximo" ou uma linha de "Para resolver" */
export type Cover = "next" | AttentionKey;

export type Lead<T> = {
  /** null = o bloco não aparece nesta loja, neste momento */
  data: T | null;
  /** os números do grupo (chaves em home.cells). Número que não existe fica de fora: não mande 0 no lugar */
  cells: CellValues;
  covers: readonly Cover[];
  /** tem algo esperando a loja aqui (atrasada, para hoje, falta avaliar, chamar de volta): a página não diz "Tudo em dia" */
  pending?: boolean;
  /** o bloco só tem um conselho: não há pessoa nem pedido nele. Na loja sem nada cadastrado, a página põe o primeiro passo no lugar */
  advice?: boolean;
  /** pedidos sem resposta que o bloco já mostra com Responder: saem do cartão de baixo */
  answers?: readonly string[];
};
export const NO_LEAD: Lead<never> = { data: null, cells: {}, covers: [] };
