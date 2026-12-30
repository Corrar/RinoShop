/** Montagem que a pessoa deixou no meio (Voltar, Esc, X): guardada só enquanto a página está aberta, para a ficha continuar de onde parou */
export type SheetDraft = {
  picked: Record<string, string[]>;
  /** a unidade na tela e as que a pessoa já viu */
  at: number;
  seen: readonly number[];
  qty: number;
  amount: number;
  note: string;
  choices: Record<string, string>;
  answers: Record<string, string>;
};

const drafts = new Map<string, SheetDraft>();
/** `line`: a linha da sacola que está sendo editada (null = item novo) */
const keyOf = (storeId: string, productId: string, line: string | null) => `${storeId}|${productId}|${line ?? ""}`;

export const readDraft = (storeId: string, productId: string, line: string | null): SheetDraft | null => drafts.get(keyOf(storeId, productId, line)) ?? null;
export const saveDraft = (storeId: string, productId: string, line: string | null, draft: SheetDraft) => void drafts.set(keyOf(storeId, productId, line), draft);
/** O item foi para a sacola (ou a linha foi salva); sem item, tudo daquela loja */
export function dropDraft(storeId: string, productId?: string, line: string | null = null) {
  if (productId) return void drafts.delete(keyOf(storeId, productId, line));
  for (const k of [...drafts.keys()]) if (k.startsWith(`${storeId}|`)) drafts.delete(k);
}
