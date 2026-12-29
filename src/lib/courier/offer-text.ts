/* Pedido oferecido a quem entrega: tipos que as telas e o servidor usam (sem nada de servidor aqui) */

import type { Point } from "@/lib/distance";

/** O que o entregador recebe com cada pedido. null = pedido de antes desta versão: segue direto, sem aceitar */
export type DeliveryAsk = {
  accepted: boolean;
  /** valor desta entrega no combinado do dia; null = diária ou entregador fixo */
  cents: number | null;
  /** o combinado paga mais para longe: o valor é "a partir de" */
  from: boolean;
  /** loja e endereço, para o mapa; null = não deu para achar o ponto */
  store: Point | null;
  door: Point | null;
  /** km em linha reta entre a loja e o endereço */
  km: number | null;
  /** a pessoa avisou que chegou na loja */
  arrived?: true;
  /** a loja avisou que está pronto para buscar */
  packed?: true;
};
/** O que a loja vê no quadro. refusedBy: quem disse que não pode (o pedido voltou a ficar sem entregador) */
export type BoardOffer = { waiting: boolean; refusedBy: string | null; arrived?: true; packed?: true };
