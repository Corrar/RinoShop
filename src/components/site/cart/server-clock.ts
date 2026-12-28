import { savedCopy } from "@/components/pwa/saved-copy-store";

/*
 * A hora do servidor no aparelho. Quem decide se a promoção do dia vale é o servidor: com o celular adiantado ou
 * atrasado, a sacola mostraria outro total e todo envio seria recusado ("o total mudou"), sem saída para a pessoa.
 */

/** Quanto o aparelho está à frente do servidor (ms). A menor diferença vista: página que veio do cache só aumenta a conta */
export const noteSkew = (prev: number | null, device: number, renderedAt: number) => Math.min(prev ?? Infinity, device - renderedAt);

/** `device` null = primeira pintura, vale a hora da página. Página recém-atualizada nunca fica atrás dela mesma */
export const serverNow = (device: number | null, renderedAt: number, skew: number | null) => (device === null ? renderedAt : Math.max(renderedAt, device - (skew ?? 0)));

let skew: number | null = null;

/** Página nova do servidor na tela: acerta o relógio (cópia guardada, sem internet, pode ser de ontem e não serve) */
export function syncServerClock(renderedAt: number | undefined) {
  if (renderedAt && savedCopy() === null) skew = noteSkew(skew, Date.now(), renderedAt);
}

export const atServer = (device: number | null, renderedAt = 0) => serverNow(device, renderedAt, skew);
