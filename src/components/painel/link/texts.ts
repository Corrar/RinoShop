import { catalogWord, photoListWord, type StoreKind } from "@/lib/verticals";

/** O que a pessoa tem na internet, com a palavra da loja dela */
export const linkWord = (kind: StoreKind) => (kind === "service" ? photoListWord(kind) : catalogWord(kind));
export const linkTitle = (kind: StoreKind) => `Link ${kind === "service" ? "da sua" : "do seu"} ${linkWord(kind)} ou site`;
/** endereço inventado, só para mostrar o formato */
export const linkExample = (kind: StoreKind) => (kind === "food" ? "cardapio.minhaloja.com.br" : "www.minhaloja.com.br");
