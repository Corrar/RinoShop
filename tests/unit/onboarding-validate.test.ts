import { describe, expect, it } from "vitest";
import { checkAccount, checkBusiness, firstError, searchPick, toggleCategory, ACCOUNT_FIELDS, BUSINESS_FIELDS } from "@/components/painel/onboarding-validate";
import { newPasswordSchema, WEAK_PASSWORD_MESSAGE } from "@/lib/password-strength";

const emptyBiz = { storeName: "", categoryIds: [], otherOn: false, categoryOther: "", whatsapp: "", document: "", cityId: null, address: "", neighborhood: "" };

describe("cadastro de empresa: validação no navegador", () => {
  it("conta vazia mostra todos os erros de uma vez", () => {
    const e = checkAccount({ ownerName: "", email: "", password: "", ownerPhone: "" });
    expect(Object.keys(e).sort()).toEqual([...ACCOUNT_FIELDS].sort());
    expect(firstError(e, ACCOUNT_FIELDS)).toBe("ownerName");
  });

  it("e-mail inválido tem mensagem própria", () => {
    for (const email of ["joana", "joana@", "joana@email", "joana@email.c", "jo ana@email.com"])
      expect(checkAccount({ ownerName: "Joana", email, password: "12345678", ownerPhone: "18997654321" }).email).toMatch(/não parece certo/);
    expect(checkAccount({ ownerName: "Joana", email: "joana@email.com.br", password: "pao-quente-7", ownerPhone: "(18) 99765-4321" })).toEqual({});
  });

  it("a senha segue a mesma regra do servidor: o aviso sai no passo dela, não no fim do cadastro", () => {
    const error = (password: string) => checkAccount({ ownerName: "Joana", email: "joana@email.com", password, ownerPhone: "18997654321" }).password;
    for (const pw of ["", "curta", "12345678", "senha123", "11111111", "a".repeat(73), "pao-quente-7"])
      expect(error(pw), pw).toBe(newPasswordSchema.safeParse(pw).error?.issues[0].message);
    expect(error("12345678")).toBe(WEAK_PASSWORD_MESSAGE);
  });

  it("negócio vazio: todos os obrigatórios de uma vez; CNPJ/CPF é opcional", () => {
    const e = checkBusiness(emptyBiz);
    expect(Object.keys(e).sort()).toEqual(["address", "categories", "city", "neighborhood", "storeName", "whatsapp"]);
    expect(e.neighborhood).toBe("Selecione o bairro.");
    expect(firstError(e, BUSINESS_FIELDS)).toBe("storeName");
  });

  it("categorias: até 2, contando o Outro, que pede um texto", () => {
    const ok = { ...emptyBiz, storeName: "Loja", whatsapp: "18997654321", cityId: 3543808, address: "Rua A, 1", neighborhood: "Centro" };
    expect(checkBusiness({ ...ok, categoryIds: ["a", "b"] })).toEqual({});
    expect(checkBusiness({ ...ok, categoryIds: ["a", "b"], otherOn: true, categoryOther: "Arte" }).categories).toMatch(/no máximo 2/);
    expect(checkBusiness({ ...ok, otherOn: true }).categoryOther).toBeTruthy();
    expect(checkBusiness({ ...ok, otherOn: true, categoryOther: "Artesanato" })).toEqual({});
    // "Outro" com texto sem sentido não passa (o ramo vira palavra de busca da loja)
    for (const junk of ["asdfgh", "kkkkkk", "123", "xzqwrt"])
      expect(checkBusiness({ ...ok, otherOn: true, categoryOther: junk }).categoryOther).toMatch(/ramo/);
    expect(checkBusiness({ ...ok, categoryIds: ["a"], document: "123" }).document).toMatch(/CPF/);
  });

  it("toggleCategory respeita o máximo e permite trocar", () => {
    expect(toggleCategory([], "a", false)).toEqual(["a"]);
    expect(toggleCategory(["a", "b"], "c", false)).toEqual(["a", "b"]);
    expect(toggleCategory(["a"], "c", true)).toEqual(["a"]);
    expect(toggleCategory(["a", "b"], "a", false)).toEqual(["b"]);
  });
});

describe("pesquisa com um resultado só já vem marcada", () => {
  const none = { ids: [] as string[], auto: null as string | null, off: null as string | null };
  const at = (q: string, before: string, found: string | null, more: object = {}) => ({ q, before, found, loading: false, otherOn: false, ...more });
  it("marca a única categoria achada, troca quando a pesquisa muda e desmarca quando deixa de ser uma só", () => {
    const one = searchPick(none, at("barb", "bar", "beleza"));
    expect(one).toMatchObject({ ids: ["beleza"], auto: "beleza" });
    expect(searchPick(one, at("eletricista", "eletricist", "servicos"))).toMatchObject({ ids: ["servicos"], auto: "servicos" });
    expect(searchPick(one, at("barbx", "barb", null))).toMatchObject({ ids: [], auto: null });
  });
  it("menos de três letras não marca; apagar não desmarca; limpar confirma", () => {
    expect(searchPick(none, at("ba", "b", "beleza"))).toEqual(none);
    const one = searchPick(none, at("barb", "bar", "beleza"));
    expect(searchPick(one, at("ba", "barb", null))).toEqual(one);
    const kept = searchPick(one, at("", "barb", null));
    expect(kept).toMatchObject({ ids: ["beleza"], auto: null });
    // a segunda categoria é a pessoa que toca
    expect(searchPick(kept, at("moda", "mod", "moda"))).toEqual(kept);
  });
  it("não mexe no que a pessoa escolheu, nem em Outro, nem enquanto confere", () => {
    const hers = { ...none, ids: ["moda"] };
    expect(searchPick(hers, at("barbeiro", "barbeir", "beleza"))).toEqual(hers);
    expect(searchPick(none, at("barbeiro", "barbeir", "beleza", { otherOn: true }))).toEqual(none);
    const one = searchPick(none, at("barb", "bar", "beleza"));
    expect(searchPick(one, at("barbxyz", "barbxy", null, { loading: true }))).toEqual(one);
  });
  it("desmarcada na mão não volta sozinha até a pesquisa ser limpa", () => {
    const off = { ids: [], auto: null, off: "beleza" };
    expect(searchPick(off, at("barbearia", "barbeari", "beleza"))).toEqual(off);
    const cleared = searchPick(off, at("", "barbearia", null));
    expect(cleared.off).toBeNull();
    expect(searchPick(cleared, at("barbearia", "", "beleza")).ids).toEqual(["beleza"]);
  });
});
