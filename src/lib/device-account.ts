/**
 * De quem são os dados que ficam no aparelho (endereço, nome, WhatsApp, sacolas, buscas, pedidos sem conta).
 * O aparelho anota a última conta que viu. O que foi feito sem login passa a ser de quem entra; quando a conta
 * sai ou dá lugar a outra, por qualquer caminho, tudo isso sai junto.
 */

/** last = a última conta que o aparelho viu; now = a de agora ("" = sem login) */
export function accountChange(last: string, now: string): "same" | "entered" | "left" {
  if (last === now) return "same";
  return last === "" ? "entered" : "left";
}

/**
 * Página aberta com uma conta (null = sem login) que não é mais a do aparelho ("" = nenhuma): saíram, entraram ou
 * trocaram de conta em outra aba. Só o servidor sabe quem está na conta: a página carrega de novo.
 */
export const pageAccountWrong = (page: string | null, device: string) => (page ?? "") !== device;

/** De quanto em quanto tempo a página aberta confere se a sessão dela ainda vale (venceu, ou foi derrubada em outro aparelho) */
export const SESSION_CHECK_MS = 5 * 60_000;
