import { createLocalStore } from "@/components/site/cart/local-store";

/* O que a pessoa aceitou sobre a posição, guardado só neste aparelho. Sai junto com a conta. */

const flag = (key: string) => createLocalStore<boolean>(key, false, (v) => (typeof v === "boolean" ? v : null));
/** ligou a posição no próprio mapa */
export const choiceStore = flag("vt-entrega-minha-posicao");
/** leu e aceitou que a posição vai à Geoapify para traçar a rota */
export const toldStore = flag("vt-entrega-aviso-geoapify");

/** `asked`: já respondeu à pergunta do primeiro "Navegar". `client`: mostrar ao cliente quando sai para entregar; null = nunca disse */
export type Accept = { asked: boolean; client: boolean | null };
export const acceptStore = createLocalStore<Accept>("vt-entrega-aceite", { asked: false, client: null }, (v) => {
  const o = v as Partial<Accept> | null;
  return o && typeof o === "object" ? { asked: o.asked === true, client: typeof o.client === "boolean" ? o.client : null } : null;
});
export const rememberClient = (client: boolean) => acceptStore.set((a) => ({ ...a, client }));

export function forgetAccept() {
  choiceStore.remove();
  toldStore.remove();
  acceptStore.remove();
}
