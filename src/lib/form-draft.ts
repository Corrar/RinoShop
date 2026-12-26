/** Regras do rascunho de formulário (sem navegador, para testar). Quem usa: components/ui/use-draft.ts */

/** Rascunho guardado na aba: os dados de origem da tela e o que a pessoa digitou */
export type StoredDraft = {
  base: string;
  values: Record<string, unknown>;
  /** guardado no envio, ainda sem a resposta do servidor */
  sent?: boolean;
};

/** O que a tela sabe do rascunho. Tudo em JSON, para comparar. */
export type DraftTrack = {
  /** dados de origem: os de quando a tela abriu, ou os que vieram do último salvamento feito nela */
  opened: string;
  /** a tela como estava no último salvamento que deu certo */
  clean: string | null;
  /** o que foi enviado e ainda não teve resposta */
  sent: string | null;
  /** dados do servidor na hora do envio: os próximos, depois do "salvo", já trazem o que foi salvo */
  from: string | null;
};

export const openDraft = (base: string): DraftTrack => ({ opened: base, clean: null, sent: null, from: null });

/** A pessoa enviou o formulário */
export const sendDraft = (t: DraftTrack, json: string, base: string): DraftTrack => ({ ...t, sent: json, from: json === base ? null : base });

/**
 * Chegou a resposta do envio (`result`, uma vez por resposta) ou dados novos do servidor (`base`).
 * Falhou: volta a valer como rascunho. Salvou: a tela está em dia. Dados novos sem um "salvo" desta tela
 * (pedido novo, edição em outro aparelho) não viram origem: o que está na tela veio dos dados antigos.
 */
export function followServer(t: DraftTrack, base: string, result: { ok: boolean } | null): DraftTrack {
  let next = t;
  if (result) next = result.ok ? { ...t, clean: t.sent ?? t.clean, sent: null } : { ...t, sent: null, from: null };
  // a resposta e os dados novos podem chegar em qualquer ordem
  if (next.sent === null && next.from !== null && next.from !== base) next = { ...next, opened: base, from: null };
  return next;
}

/** O que guardar na aba para a tela como está agora (null = nada a recuperar) */
export function draftToStore(t: DraftTrack, json: string): StoredDraft | null {
  if (json === t.opened || json === t.clean) return null;
  return { base: t.opened, values: JSON.parse(json) as Record<string, unknown>, ...(json === t.sent ? { sent: true } : {}) };
}

/**
 * A tela fechou com o envio no ar e o app abriu `path`: salvou, e o rascunho sai. Só no login é diferente:
 * a sessão venceu antes de salvar, e o rascunho volta a valer.
 */
export const draftOnLeave = (t: DraftTrack, json: string, path: string): StoredDraft | null =>
  path === "/entrar" ? draftToStore({ ...t, sent: null }, json) : null;

/**
 * O rascunho guardado serve para a tela que está abrindo? Não serve se os dados mudaram desde então (outro
 * aparelho, ou ele mesmo já foi salvo). Enviado e sem resposta, só se a página foi recarregada: se o app
 * abriu a página seguinte, o envio deu certo.
 */
export function draftFits(saved: StoredDraft | null, base: string, reloaded: boolean): saved is StoredDraft {
  return Boolean(saved) && saved!.base === base && (!saved!.sent || reloaded);
}
