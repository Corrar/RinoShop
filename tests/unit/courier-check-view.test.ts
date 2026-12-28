import { expect, it } from "vitest";
import { askField } from "@/lib/courier/check-view";
import { decide, type Reading, type Typed } from "@/lib/courier/auto-check/decide";

/** O passo do cadastro sai da frase do agente: se decide.ts mudar a frase, é aqui que aparece */
const files = ["CNH", "CNH_BACK", "SELFIE", "PHOTO", "BIKE_DOC"] as const;
const typed: Typed = { name: "Pessoa Exemplo", cpf: "52998224725", birth: "1995-05-10", code: "0427", plate: "ABC1D23", minAge: 21, yearsA: 2, today: "2027-01-09", first: true, wholeCnh: false, need: ["cpf"], sent: [...files] };
const reading = (cnh: Partial<Reading["cnh"]>, plate = "ABC1D23", photo: Reading["photo"] = "ONE"): Reading => ({
  files: files.map((file) => ({ file, right: true, clear: true, flaw: "none", signs: [] })), orders: false,
  cnh: { name: "PESSOA EXEMPLO", cpf: "52998224725", birth: "10/05/1995", expires: "09/01/2030", categories: "AB", first: "20/06/2015", catA: "", ear: "YES", earOn: "FRONT", regFront: "", regBack: "", ...cnh },
  selfie: { paper: true, code: "0427", people: "ONE" }, photo, course: { name: "" }, bike: { plate, rental: "UNSEEN", inspection: "UNSEEN" },
});
const steps = (r: Reading) => {
  const d = decide(r, typed);
  return d.action === "FIX" ? d.asks.map(askField) : d.action;
};

it("dado digitado leva ao passo dele; arquivo não leva a passo nenhum", () => {
  expect(steps(reading({ birth: "11/05/1995" }))).toEqual(["you"]);
  expect(steps(reading({ cpf: "11144477735" }))).toEqual(["name"]);
  expect(steps(reading({ name: "OUTRA PESSOA", birth: "11/05/1995" }))).toEqual(["name"]);
  expect(steps(reading({}, "XYZ9A88"))).toEqual(["bike"]);
  expect(steps(reading({ expires: "01/01/2027" }, undefined, "MORE"))).toEqual([null, null]);
  // escrito por uma pessoa: não dá para saber
  expect(askField({ text: "Confira o seu nome.", files: [] })).toBeNull();
});
