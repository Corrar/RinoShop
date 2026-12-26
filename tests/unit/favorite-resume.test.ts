import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { destination, safeNext } from "@/app/(auth)/safe-next";
import { cleanAddress, favoriteLogin, markFavorite, takeFavorite } from "@/lib/favorite-resume";

/* Quem toca no coração sem conta volta do login para a mesma lista, com a loja salva mesmo que ela não esteja na tela */

const ID = "cmabc123def456ghi789jkl01";
const at = (address: string) => new URL(address, "http://vitraa.local");
/** o caminho de verdade: tela de entrar → safeNext → destino do cliente */
const back = (address: string, id = ID) => destination("CUSTOMER", safeNext(at(favoriteLogin(at(address), id)).searchParams.get("next")));

describe("endereço de volta do login", () => {
  it("guarda a busca e os filtros da lista", () => {
    expect(back("/buscar?q=pizza")).toBe(`/buscar?q=pizza&favoritar=${ID}`);
    expect(back("/?cat=lanches&lojas=24")).toBe(`/?cat=lanches&lojas=24&favoritar=${ID}`);
    expect(back("/favoritos")).toBe(`/favoritos?favoritar=${ID}`);
    expect(at(back("/buscar?q=pão+de+açúcar&ordem=taxa")).searchParams.get("q")).toBe("pão de açúcar");
  });

  it("tocou no coração de outra loja antes de concluir: fica um 'favoritar' só, o último", () => {
    expect(back(`/buscar?favoritar=outra&q=pizza`)).toBe(`/buscar?favoritar=${ID}&q=pizza`);
  });

  it("diz à tela de entrar por que a conta é pedida", () => {
    expect(at(favoriteLogin(at("/"), ID)).searchParams.get("motivo")).toBe("favorito");
  });

  it("busca comprida demais para a tela de entrar: perde a busca, não a loja", () => {
    expect(back(`/buscar?q=${"ç".repeat(120)}`)).toBe(`/buscar?favoritar=${ID}`);
  });
});

describe("terminar o que a pessoa pediu", () => {
  const box = new Map<string, string>();
  beforeEach(() => {
    box.clear();
    vi.stubGlobal("sessionStorage", { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => box.set(k, v), removeItem: (k: string) => box.delete(k) });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("só vale para o coração tocado neste aparelho, e uma vez só", () => {
    markFavorite(ID, "HOME");
    expect(takeFavorite(ID)).toEqual({ source: "HOME" });
    expect(takeFavorite(ID)).toBeNull();
  });

  it("link com ?favoritar= mandado por outra pessoa não salva nada", () => {
    expect(takeFavorite(ID)).toBeNull();
    markFavorite("outra-loja", "HOME");
    expect(takeFavorite(ID)).toBeNull();
    // e não gasta o pedido da outra loja
    expect(takeFavorite("outra-loja")).toEqual({ source: "HOME" });
  });

  it("navegador sem sessionStorage não quebra a tela", () => {
    vi.stubGlobal("sessionStorage", { getItem: () => { throw new Error("bloqueado"); }, setItem: () => { throw new Error("bloqueado"); }, removeItem: () => undefined });
    expect(() => markFavorite(ID)).not.toThrow();
    expect(takeFavorite(ID)).toBeNull();
  });

  it("limpa o endereço sem mexer no resto; já limpo, não há o que fazer", () => {
    expect(cleanAddress(at(`/buscar?q=pizza&favoritar=${ID}#lojas`))).toBe("/buscar?q=pizza#lojas");
    expect(cleanAddress(at(`/?favoritar=${ID}`))).toBe("/");
    expect(cleanAddress(at("/buscar?q=pizza"))).toBeNull();
  });
});
