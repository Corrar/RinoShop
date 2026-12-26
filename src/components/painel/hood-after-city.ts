import { exactHood } from "./hood-picker";

/**
 * O bairro depois de trocar a cidade: fica se existe na lista da nova. Fora da lista, só fica o que é para
 * manter: `keep` é o bairro achado pelo GPS, ou `true` no rascunho, em que cidade e bairro voltam juntos.
 * `before` é o que estava no campo na hora da troca: diferente disso, a pessoa já escreveu o da cidade nova.
 */
export function hoodAfterCity(list: string[], current: string, keep?: string | true, before = current): string {
  return exactHood(list, current) ?? (keep === true || (keep && current === keep) || current !== before ? current : "");
}
