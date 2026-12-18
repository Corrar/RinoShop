/**
 * Endereços na conta: regras puras de sincronia entre o aparelho e a conta.
 * Regras em docs/superpowers/specs/2026-12-18-enderecos-na-conta-design.md (8 e 9).
 */

const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Mesmo endereço = mesma rua, número e cidade (sem acento, maiúscula ou espaço a mais; o bairro fica de fora) */
export function addressKey(a: { street: string; number: string; city: string }) {
  return [fold(a.street), fold(a.number), fold(a.city)].join("|");
}

/**
 * O que o aparelho sabe do endereço em uso:
 * owner = conta de onde ele veio ("" = digitado sem login) · savedId = endereço da conta em uso ·
 * seededFor = conta para a qual o aparelho já se preencheu sozinho (uma vez por login)
 */
export type AddressMeta = { owner: string; savedId: string; seededFor: string };

export const EMPTY_META: AddressMeta = { owner: "", savedId: "", seededFor: "" };

/**
 * clear: o endereço do aparelho é de outra conta (ou de quem saiu) e precisa sumir.
 * seed: preencher com o endereço mais recente da conta (só com o aparelho vazio, uma vez por login).
 */
export function syncDecision({ userId, meta, deviceEmpty }: { userId: string | null; meta: AddressMeta; deviceEmpty: boolean }) {
  const clear = meta.owner !== "" && meta.owner !== (userId ?? "");
  const seed = Boolean(userId) && meta.seededFor !== userId && (deviceEmpty || clear);
  return { clear, seed };
}

/** O mais recente da cidade da vitrine (a lista já vem do mais usado para o menos) */
export function pickSeed<T extends { city: string }>(list: readonly T[], citySlug: string): T | null {
  return list.find((a) => a.city === citySlug) ?? null;
}
