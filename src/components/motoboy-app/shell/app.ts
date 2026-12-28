/**
 * O Vitraa Entrega (app do motoboy) num lugar só. Ele mora em /motoboy/ no mesmo endereço do Vitraa; se um dia ganhar um
 * endereço próprio (subdomínio), muda aqui: escopo, início e o link que as outras telas abrem.
 */
export const RIDER_APP = {
  name: "Vitraa Entrega",
  shortName: "Entrega",
  id: "/motoboy",
  /** com a barra do fim: /motoboys é o cadastro público, no app do cliente */
  scope: "/motoboy/",
  start: "/motoboy/entregas",
  earnings: "/motoboy/ganhos",
  manifest: "/motoboy/manifest.webmanifest",
  icon: "/icons/motoboy/icon-192.png",
} as const;
