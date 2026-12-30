/** Avisos que o aparelho não deixa ligar com um toque: o caminho para liberar, e a saída do navegador do Instagram e do Facebook. */

/** Onde a pessoa libera os avisos que ela bloqueou, com as palavras do aparelho dela. `app` = o Vitraa instalado; `touch` = Mac com toque, que é um iPad */
export function unblockSteps({ ua, app = false, touch = false }: { ua: string; app?: boolean; touch?: boolean }): string[] {
  const mac = /Macintosh/i.test(ua);
  const ipad = /iPad/i.test(ua) || (mac && touch);
  if (ipad || /iPhone|iPod/i.test(ua)) return [`Abra os Ajustes do ${ipad ? "iPad" : "iPhone"}`, "Toque em Notificações e em Vitraa", "Ligue Permitir Notificações"];
  if (/Android/i.test(ua))
    return app
      ? ["Segure o ícone do Vitraa e toque em Informações do app", "Toque em Notificações", "Ligue as notificações e volte aqui"]
      : ["Toque no ícone ao lado do endereço, no alto da tela", "Toque em Permissões e em Notificações", "Escolha Permitir e volte aqui"];
  const safari = mac && !/Chrome|Edg|Firefox/i.test(ua);
  if (safari) return [app ? "Abra os Ajustes do Sistema do Mac" : "Abra o menu Safari e clique em Ajustes", app ? "Clique em Notificações e em Vitraa" : "Em Sites, clique em Notificações", "Permita o Vitraa e volte aqui"];
  if (app) return ["Clique nos três pontos, no alto da janela", "Abra Informações do app e ligue Notificações", "Volte a esta tela"];
  return ["Clique no ícone ao lado do endereço do site", "Ligue Notificações", "Volte a esta tela"];
}

/** O pedido aberto pela conta não leva a chave no endereço: em outro navegador, sem ela, a página dele não existe. Entrando na conta, a pessoa cai nele */
export const orderHrefOutside = (id: string, token: string | null) => (token ? undefined : `/entrar?next=${encodeURIComponent(`/pedido/${id}`)}`);

/** O mesmo endereço, aberto no Chrome do Android */
export function chromeLink(href: string): string {
  const u = new URL(href);
  return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=${u.protocol.replace(":", "")};package=com.android.chrome;end`;
}
