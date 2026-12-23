/** Endereços do "guardar na conta" (tela do pedido, página e confirmação usam os mesmos) */

const withToken = (path: string, token: string | null, extra: Record<string, string> = {}) => {
  const qs = new URLSearchParams({ ...(token ? { t: token } : {}), ...extra }).toString();
  return qs ? `${path}?${qs}` : path;
};

export const saveHref = (id: string, token: string | null) => withToken(`/pedido/${id}/guardar`, token);

export const loginToSaveHref = (id: string, token: string | null) => `/entrar?next=${encodeURIComponent(saveHref(id, token))}`;

/** volta para a tela do pedido com o resultado */
export const savedHref = (id: string, token: string | null, ok: boolean) => withToken(`/pedido/${id}`, token, { guardado: ok ? "sim" : "nao" });

export const orderHref = (id: string, token: string | null) => withToken(`/pedido/${id}`, token);
