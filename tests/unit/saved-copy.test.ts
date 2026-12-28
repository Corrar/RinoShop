import { describe, expect, it } from "vitest";
import { savedLinks, storeName } from "@/app/offline/saved-pages";
import { pageToSave, pillText, savedCopyAt, savedWhen, warmPaths } from "@/lib/saved-copy";

const NOW = new Date(2026, 11, 27, 20, 0).getTime();

describe("cópia guardada: o que a faixa diz", () => {
  it("com internet e página de agora, nada", () => expect(pillText(true, null, NOW)).toBeNull());
  it("caiu com a página aberta: só avisa", () => expect(pillText(false, null, NOW)).toBe("Sem internet"));
  it("página guardada: diz de quando é; com sinal, é a internet que está fraca", () => {
    const at = new Date(2026, 11, 27, 19, 3).getTime();
    expect(pillText(false, at, NOW)).toBe("Sem internet · salvo às 19:03");
    expect(pillText(true, at, NOW)).toBe("Internet fraca · salvo às 19:03");
  });
  it("de ontem e de antes", () => {
    expect(savedWhen(new Date(2026, 11, 26, 23, 59).getTime(), NOW)).toBe("ontem às 23:59");
    expect(savedWhen(new Date(2026, 11, 25, 9, 0).getTime(), NOW)).toBe("em 25/12");
  });
  it("marca ausente ou estranha não é cópia", () => {
    expect(savedCopyAt(undefined)).toBeNull();
    expect(savedCopyAt("")).toBeNull();
    expect(savedCopyAt("abc")).toBeNull();
    expect(savedCopyAt("1800000000000")).toBe(1_800_000_000_000);
  });
  it("telas da conta só são guardadas sozinhas com login", () => {
    expect(warmPaths(false)).not.toContain("/perfil");
    expect(warmPaths(true)).toEqual(expect.arrayContaining(["/favoritos", "/perfil?aba=dados", "/perfil?aba=enderecos"]));
  });
});

describe("endereço a guardar", () => {
  it("limpo; pedido e orçamento levam só o código do link", () => {
    expect(pageToSave("/loja/x", "?from=QR&t=1")).toBe("/loja/x");
    expect(pageToSave("/pedido/p1", "?t=a%2Bb&guardado=sim")).toBe("/pedido/p1?t=a%2Bb");
    expect(pageToSave("/orcamento/o1", "")).toBe("/orcamento/o1");
    expect(pageToSave("/matricula/m1", "?t=a%2Bb&x=1")).toBe("/matricula/m1?t=a%2Bb");
    expect(pageToSave("/perfil", "?aba=enderecos")).toBe("/perfil?aba=enderecos");
    expect(pageToSave("/perfil", "?aba=seguranca")).toBe("/perfil");
  });
});

describe("tela sem internet: o que dá para abrir", () => {
  it("telas principais na ordem do app e lojas da mais recente para a mais antiga", () => {
    const got = savedLinks([
      { path: "/loja/a", title: "Loja A" },
      { path: "/pedidos", title: "Meus pedidos" },
      { path: "/", title: "Vitraa" },
      { path: "/loja/b", title: "Loja B" },
      { path: "/pedido/x1", title: "Acompanhar pedido" },
    ]);
    expect(got.main.map((l) => l.href)).toEqual(["/", "/pedidos"]);
    expect(got.stores.map((l) => l.label)).toEqual(["Loja B", "Loja A"]);
  });
  it("tira do título o que não é o nome da loja", () => {
    expect(storeName("Cantina da Nonna — Massas em Piacatu · Vitraa")).toBe("Cantina da Nonna");
    expect(storeName("Pet & Cia · Vitraa")).toBe("Pet & Cia");
  });
});
