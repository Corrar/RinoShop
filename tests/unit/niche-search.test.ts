import { describe, expect, it } from "vitest";
import { editDistance, nicheLabel, searchNiches, type NicheCategory } from "@/lib/niche-search";

const cats: NicheCategory[] = [
  { id: "c-doces", slug: "acai-e-doces", name: "Açaí e Doces", keywords: "acai,açaí,sorvete,doce,bolo,confeitaria" },
  { id: "c-merc", slug: "mercados", name: "Mercados", keywords: "mercado,supermercado,mercearia,acougue,bebida" },
  { id: "c-auto", slug: "automotivo", name: "Automotivo", keywords: "mecanica,oficina,pneu,borracharia,lava jato" },
  { id: "c-moda", slug: "moda", name: "Moda e Roupas", keywords: "roupa,roupas,boutique" },
  { id: "c-casa", slug: "casa-e-construcao", name: "Casa e Construção", keywords: "material de construcao,tinta,ferragem,moveis" },
  { id: "c-serv", slug: "servicos", name: "Serviços", keywords: "eletricista,encanador,grafica" },
];

describe("pesquisa de ramo no cadastro", () => {
  it("vazio não filtra nada", () => {
    expect(searchNiches("  ", cats)).toEqual({ status: "empty" });
  });

  it("acha a categoria pelo nome, sem acento e pelo começo", () => {
    expect(searchNiches("mercad", cats)).toMatchObject({ status: "match", ids: ["c-merc"] });
    expect(searchNiches("CONSTRUÇÃO", cats)).toMatchObject({ status: "match", ids: ["c-casa"] });
  });

  it("ramo conhecido leva à categoria onde ele já cabe", () => {
    expect(searchNiches("Sorveteria", cats)).toMatchObject({ status: "match", ids: ["c-doces"], via: "Sorveteria" });
    expect(searchNiches("açougue", cats)).toMatchObject({ status: "match", via: "Açougue" });
    expect(searchNiches("lava jato", cats)).toMatchObject({ status: "match", ids: ["c-auto"] });
  });

  it("o aviso usa a palavra que a pessoa digitou e some quando ela já digitou a categoria", () => {
    expect(searchNiches("gelateria", cats)).toMatchObject({ status: "match", ids: ["c-doces"], via: "Gelateria" });
    expect(searchNiches("mercad", cats)).toMatchObject({ status: "match", ids: ["c-merc"], via: null });
    // erro de digitação: o nome certo do ramo
    expect(searchNiches("sorveteira", cats)).toMatchObject({ via: "Sorveteria" });
  });

  it("aguenta erro de digitação e plural", () => {
    expect(searchNiches("sorveteira", cats)).toMatchObject({ status: "match", ids: ["c-doces"] });
    expect(searchNiches("borracharias", cats)).toMatchObject({ status: "match", ids: ["c-auto"] });
  });

  it("ramo real sem categoria vira sugestão de Outro com o nome bem escrito", () => {
    expect(searchNiches("bicicletaria", cats)).toMatchObject({ status: "other", name: "Bicicletaria" });
    expect(searchNiches("floricultura", cats)).toMatchObject({ status: "other", name: "Floricultura" });
    expect(searchNiches("funeraria", cats)).toMatchObject({ status: "other", name: "Funerária" });
    expect(searchNiches("bicicletria", cats)).toMatchObject({ status: "other", name: "Bicicletaria" });
    expect(searchNiches("tatuagem", cats)).toMatchObject({ status: "other", name: "Estúdio de tatuagem" });
  });

  it("palavra sem sentido não vira ramo", () => {
    for (const q of ["asdfg", "kkkkkk", "xzqwrt", "123", "ab", "xyz"]) expect(searchNiches(q, cats).status).toBe("noise");
  });

  it("termo desconhecido fica para o agente conferir (não inventa sozinho)", () => {
    expect(searchNiches("Cutelaria", cats)).toEqual({ status: "unknown", term: "Cutelaria" });
    expect(searchNiches("blorpinator", cats).status).toBe("unknown");
  });

  it("distância de edição conta troca de letras vizinhas como 1", () => {
    expect(editDistance("sorveteria", "sorvetreia")).toBe(1);
    expect(editDistance("abc", "xyzw", 2)).toBe(3);
  });

  it("rótulo com maiúscula e sem espaços sobrando", () => {
    expect(nicheLabel("  cutelaria   artesanal ")).toBe("Cutelaria artesanal");
  });
});
