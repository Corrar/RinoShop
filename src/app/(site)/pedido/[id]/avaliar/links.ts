/** Endereços do fluxo da estrela do "Como foi?" (página e confirmação usam os mesmos) */

export const parseNota = (raw: unknown): number | null => {
  const n = Number(typeof raw === "string" ? raw : NaN);
  return Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
};

/** a própria página da estrela (destino do login) */
export const rateHref = (id: string, token: string | null, nota: number | null) =>
  `/pedido/${id}/avaliar?${new URLSearchParams({ ...(token ? { t: token } : {}), ...(nota ? { nota: String(nota) } : {}) })}`;

export const loginHref = (id: string, token: string | null, nota: number | null) => `/entrar?next=${encodeURIComponent(rateHref(id, token, nota))}`;

/** volta para a tela do pedido avisando que não deu para avaliar por ele */
export const unavailableHref = (id: string, token: string | null) =>
  `/pedido/${id}?${new URLSearchParams({ ...(token ? { t: token } : {}), avaliar: "indisponivel" })}`;

/** formulário na página da loja, já para este pedido e com a nota marcada */
export const storeReviewHref = (slug: string, orderId: string, nota: number | null) =>
  `/loja/${slug}?${new URLSearchParams({ avaliar: orderId, ...(nota ? { nota: String(nota) } : {}) })}#avaliacoes`;
