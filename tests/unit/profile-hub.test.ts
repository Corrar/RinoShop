import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { headerModeFor } from "@/components/site/discovery/header-shell";
import { profileProgress, profileShortcuts, profileTab, shownPhone } from "@/lib/profile-hub";

const full = { name: "Ana Souza", phone: "18999990000", favorites: 2, reviews: 1, completed: 3 };

describe("próximo passo do perfil", () => {
  it("mostra só o primeiro que falta, na ordem que mais ajuda a loja", () => {
    expect(profileProgress({ ...full, name: "Ana", phone: null }).next?.key).toBe("name");
    expect(profileProgress({ ...full, phone: null, favorites: 0 }).next).toMatchObject({ key: "phone", href: "/perfil?aba=dados" });
    expect(profileProgress({ ...full, favorites: 0, reviews: 0 }).next?.key).toBe("favorite");
  });
  it("só pede nota a quem tem compra concluída; sem isso, o passo não existe", () => {
    expect(profileProgress({ ...full, reviews: 0 }).next).toMatchObject({ key: "review", href: "/pedidos" });
    expect(profileProgress({ ...full, reviews: 0, completed: 0 })).toEqual({ done: 3, total: 3, next: null });
    expect(profileProgress({ ...full, completed: 0 })).toEqual({ done: 4, total: 4, next: null });
  });
  it("completo: nada a pedir", () => {
    expect(profileProgress(full)).toEqual({ done: 4, total: 4, next: null });
  });
});

describe("abas do perfil", () => {
  it("endereço novo, links antigos e lixo", () => {
    expect(profileTab({ aba: "enderecos" })).toBe("enderecos");
    expect(profileTab({ secao: "senha" })).toBe("seguranca");
    expect(profileTab({ secao: "dados" })).toBe("dados");
    expect(profileTab({ secao: "avaliacoes" })).toBe("atividade");
    expect(profileTab({ aba: ["dados", "app"] })).toBe("voce");
    expect(profileTab({ secao: "constructor" })).toBe("voce");
    expect(profileTab({})).toBe("voce");
  });
});

describe("atalhos", () => {
  it("cada um tem figura, e o zero não vira número", () => {
    const list = profileShortcuts({ orders: 3, favorites: 0, reviews: 120 });
    expect(list.map((s) => [s.label, s.count])).toEqual([["Pedidos", "3"], ["Favoritas", null], ["Avaliações", "99+"], ["Cupons", null]]);
    for (const s of list) expect(existsSync(`public${s.art.split("?")[0]}`), s.art).toBe(true);
  });
});

it("telefone como a pessoa escreve", () => {
  expect(shownPhone("18999990000")).toBe("(18) 99999-0000");
  expect(shownPhone("1833330000")).toBe("(18) 3333-0000");
  expect(shownPhone(null)).toBe("");
});

it("no celular o Perfil fica só com o endereço no topo, sem a busca", () => {
  expect(headerModeFor("/perfil")).toBe("top");
  expect(headerModeFor("/pedidos")).toBe("home");
  expect(headerModeFor("/")).toBe("start");
});
