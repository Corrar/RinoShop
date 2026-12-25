/** Endereços do "guardar na conta" (tela do pedido, página e confirmação usam os mesmos) */

const withToken = (path: string, token: string | null, extra: Record<string, string> = {}) => {
  const qs = new URLSearchParams({ ...(token ? { t: token } : {}), ...extra }).toString();
  return qs ? `${path}?${qs}` : path;
};

export const saveHref = (id: string, token: string | null) => withToken(`/pedido/${id}/guardar`, token);

/** motivo=pedido: o texto da tela fala do pedido e o cadastro já vem com nome e telefone da sacola */
export const loginToSaveHref = (id: string, token: string | null) => `/entrar?motivo=pedido&next=${encodeURIComponent(saveHref(id, token))}`;

/** convite para criar conta: depois do cadastro a pessoa cai na confirmação */
export const signupToSaveHref = (id: string, token: string | null) => `/cadastro?motivo=pedido&next=${encodeURIComponent(saveHref(id, token))}`;

/** volta para a tela do pedido com o resultado */
export const savedHref = (id: string, token: string | null, ok: boolean) => withToken(`/pedido/${id}`, token, { guardado: ok ? "sim" : "nao" });

export const orderHref = (id: string, token: string | null) => withToken(`/pedido/${id}`, token);
