import { catalogWord, type StoreKind } from "@/lib/verticals";

/** Avisos da lista de produtos (?salvo=…): com a loja fora do ar a página dela não existe, então nada "já aparece" */
const SAVED: Record<string, (live: boolean, kind: StoreKind) => string> = {
  novo: (live) => `Produto cadastrado! ${live ? "Ele já aparece na sua página." : "Ele aparece na sua página quando a loja estiver no ar."}`,
  prontos: (live) => `Itens na loja. ${live ? "Eles já aparecem na sua página." : "Eles aparecem na sua página quando a loja estiver no ar."} Toque em cada um para pôr foto e acertar os detalhes.`,
  editado: () => "Produto atualizado.",
  removido: () => "Produto excluído.",
  fotos: () => "Pronto: todos os produtos estão com foto.",
  ordem: (live, kind) => `${catalogWord(kind) === "cardápio" ? "Cardápio" : "Catálogo"} salvo: ordem, seções e destaques. ${live ? "A sua página já mostra assim." : "A sua página mostra assim quando a loja estiver no ar."}`,
};

/** Loja de roupa: lá os produtos são peças */
const PIECES: typeof SAVED = {
  novo: (live) => `Peça cadastrada! ${live ? "Ela já aparece na sua página." : "Ela aparece na sua página quando a loja estiver no ar."}`,
  editado: () => "Peça atualizada.",
  removido: () => "Peça excluída.",
  fotos: () => "Pronto: todas as peças estão com foto.",
};

/** Texto do aviso; a chave vem do endereço, então a desconhecida não mostra nada */
export const productSaved = (key: unknown, storeStatus: string, kind: StoreKind): string | null =>
  typeof key === "string" && Object.hasOwn(SAVED, key) ? ((kind === "fashion" && Object.hasOwn(PIECES, key) && PIECES[key]) || SAVED[key])(storeStatus === "ACTIVE", kind) : null;
