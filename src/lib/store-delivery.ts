import type { DeliveryZone } from "./cart";

/**
 * Campos de entrega gravados ao salvar a loja. Com a entrega desligada, bairros, taxa e
 * tempos ficam como estavam: quem pausa a entrega por um dia não precisa redigitar tudo
 * ao religar. A vitrine, o checkout e o pedido só usam esses campos com a entrega ligada.
 */
export function deliveryFieldsOnSave(
  deliveryAvailable: boolean,
  v: { deliveryFee: number | null; deliveryTimeMin: number | null; deliveryTimeMax: number | null },
  zones: DeliveryZone[],
  zonesOnly: boolean,
) {
  if (!deliveryAvailable) return { deliveryAvailable };
  return {
    deliveryAvailable,
    deliveryFee: v.deliveryFee,
    deliveryZones: zones,
    deliveryZonesOnly: zones.length > 0 && zonesOnly,
    deliveryTimeMin: v.deliveryTimeMin,
    deliveryTimeMax: v.deliveryTimeMax,
  };
}
