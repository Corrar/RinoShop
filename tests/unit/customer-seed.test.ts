/** Nome e WhatsApp da sacola x conta: acompanham o Perfil e somem quando a conta sai do aparelho. */
import { describe, expect, it } from "vitest";
import { NO_PROFILE, seededCustomer } from "@/lib/address-sync";

const maria = { account: "maria", name: "Maria Lima", phone: "(18) 99876-5432" };
const joao = { account: "joao", name: "João Dias", phone: "(18) 99111-2222" };
/** o resto da sacola (endereço, pagamento) não é assunto daqui */
const bag = (name: string, phone: string) => ({ name, phone, address: "Rua A, 1" });

describe("seededCustomer", () => {
  it("campo vazio recebe o da conta", () => {
    expect(seededCustomer(bag("", " "), NO_PROFILE, maria)).toEqual(bag("Maria Lima", "(18) 99876-5432"));
    expect(seededCustomer(bag("Maria Lima", ""), maria, maria)).toEqual(bag("Maria Lima", "(18) 99876-5432"));
  });
  it("mudou no Perfil: a sacola passa a usar o novo, campo a campo", () => {
    const now = { ...maria, phone: "(18) 99000-1111" };
    expect(seededCustomer(bag(maria.name, maria.phone), maria, now)).toEqual(bag("Maria Lima", "(18) 99000-1111"));
    // o nome não mudou no Perfil: o digitado (pedido para outra pessoa) fica
    expect(seededCustomer(bag("Para a Tia Rosa", maria.phone), maria, now)).toEqual(bag("Para a Tia Rosa", "(18) 99000-1111"));
  });
  it("digitado na sacola fica enquanto o Perfil não muda", () => {
    const typed = bag("Tia Rosa", "(18) 98888-7777");
    expect(seededCustomer(typed, maria, maria)).toBe(typed);
    // o mesmo número escrito de outro jeito não é mudança
    expect(seededCustomer(typed, { ...maria, phone: "5518998765432" }, maria)).toBe(typed);
  });
  it("outra conta no mesmo aparelho: vale só o que é dela", () => {
    expect(seededCustomer(bag(joao.name, joao.phone), joao, maria)).toEqual(bag("Maria Lima", "(18) 99876-5432"));
    expect(seededCustomer(bag("Tia do João", "(18) 98888-7777"), joao, maria)).toEqual(bag("Maria Lima", "(18) 99876-5432"));
    // conta sem WhatsApp: fica vazio para a pessoa digitar, nunca o de quem saiu
    expect(seededCustomer(bag(joao.name, joao.phone), joao, { ...maria, phone: "" })).toEqual(bag("Maria Lima", ""));
  });
  it("saiu da conta: nome e WhatsApp somem do aparelho", () => {
    expect(seededCustomer(bag(joao.name, joao.phone), joao, NO_PROFILE)).toEqual(bag("", ""));
  });
  it("digitado sem login fica, antes e depois de entrar", () => {
    const typed = bag("Ana", "(18) 97777-6666");
    expect(seededCustomer(typed, NO_PROFILE, NO_PROFILE)).toBe(typed);
    expect(seededCustomer(typed, NO_PROFILE, maria)).toBe(typed);
  });
});
