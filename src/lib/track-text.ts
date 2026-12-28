/* Acompanhamento da entrega: tipos e frases que as telas e o servidor usam (sem nada de servidor aqui) */

/** Última posição de quem está levando: sempre com a hora, porque o celular só informa com o app aberto */
export type TrackSpot = { lat: number; lng: number; /** ISO */ at: string };
/** O que o cliente e a loja recebem enquanto o pedido está a caminho (null = nada a mostrar) */
export type OrderTrackView = { /** ISO: tocou em "Estou chegando" */ arrivingAt: string | null; spot: TrackSpot | null; /** há posição, mas ela não veio aqui: é para buscar já */ later?: boolean };
/** A busca só da posição. `now`: a hora do servidor (o relógio do aparelho pode estar errado) */
export type TrackAnswer = { track: OrderTrackView | null; now: string };
/** O que o entregador recebe de cada entrega */
export type DeliveryTrack = { arriving: boolean; /** está mandando a posição deste pedido */ sharing: boolean };
