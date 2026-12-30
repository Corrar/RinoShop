/** Número escrito nunca some calado nem vai para outro item: dois valores viram pergunta, número do nome não é preço. */
import { describe, expect, it } from "vitest";
import { readDeeds } from "@/lib/store-guide/deeds/read";
import { orderExamples } from "@/lib/store-guide/deeds/ready";
import type { DeedPlace } from "@/lib/store-guide/deeds/types";
import { barbeiro, brief, doces, item, nutri, pet, place } from "./deeds-kit";

type Case = [said: string, want: string | null];
const table = (title: string, at: DeedPlace, cases: Case[]) => describe(title, () => void it.each(cases)("%s → %s", (said, want) => expect(brief(readDeeds(said, at), at)).toBe(want)));
const TWO = "?R$ 200,00|R$ 220,00|Deixar como está";
const FIX = "?R$ 200,00|R$ 210,00|Deixar como está";

table("dois valores para a mesma coisa", nutri, [
  ["muda a consulta para 200 ou 220", TWO],
  ["muda a consulta para 200, 220 ou 250", "?R$ 200,00|R$ 220,00|R$ 250,00|Deixar como está"],
  ["a consulta agora é 200. não, 210", FIX],
  ["a consulta agora é 200, ou melhor 210", FIX],
  ["a consulta agora é 200. Errei, é 210", FIX],
  ["muda a consulta para 200\n210", FIX],
  ["muda a consulta para 200-220", TWO],
  ["muda a consulta para 200/220", TWO],
  ["muda a consulta para 200 a 220", TWO],
  ["coloca 200 ou 220 na consulta", TWO],
  ["muda a consulta para 200. não, a consulta é 210", FIX],
  ["muda a consulta para 200 e a consulta para 220", TWO],
  ["muda a consulta para 200 e 220", TWO],
  ["muda a consulta e o retorno para 200 e 90", "?Mudar|Deixar como está"],
  ["muda a consulta para 180 ou 200", "?R$ 180,00|R$ 200,00|Deixar como está"],
  ["muda a consulta para 200 e o retorno para 90 ou 100", "Consulta=200; ?R$ 90,00|R$ 100,00|Deixar como está"],
  ["muda a consulta para 200 e o retorno para 90. não, 100", "?R$ 90,00|R$ 100,00|Deixar como está; ?Mudar|Deixar como está"],
  ["muda a consulta para 200. não, muda o retorno para 90", "Retorno=90; ?Mudar|Deixar como está"],
  ["muda a consulta para 200. não, o retorno para 90", "?Mudar|Deixar como está; ?Mudar|Deixar como está"],
  ["consulta dura 45 minutos ou 60 minutos", "?45 min|1h|Deixar como está"],
  ["a consulta dura 45 ou 60 minutos", "?45 min|1h|Deixar como está"],
  ["coloca 15 ou 30 dias de retorno na consulta", "?15 dias|30 dias|Deixar como está"],
  ["coloca drenagem 90 ou 100", "?R$ 90,00|R$ 100,00|Deixar como está"],
  ["cadastra drenagem por 90 ou 100", "?R$ 90,00|R$ 100,00|Deixar como está"],
  ["muda o nome da consulta para consulta nutricional ou consulta completa", "?Consulta nutricional|Consulta completa|Deixar como está"],
  ["muda a palestra para 600 ou 700", "?Abrir Palestra"],
  ["muda a consulta para 200 e o retorno para 90", "Consulta=200; Retorno=90"],
  ["muda a consulta de 180 para 200", "Consulta=200"],
]);
table("centavos sem a vírgula", doces, [["muda a coxinha para 7 50", "?R$ 7,50|R$ 7,00|R$ 50,00|Deixar como está"]]);
it("dia e hora não viram dinheiro no aviso", () => {
  for (const t of ["não atendo dia 5. não, dia 6", "sábado abro das 8 às 12. não, 13"]) expect(readDeeds(t, nutri)).toMatchObject({ deeds: [], missed: true });
  for (const t of ["não atendo dia 5. não, dia 6", "sábado abro das 8 às 12. não, 13"]) expect(readDeeds(t, nutri)!.left).toBeUndefined();
});
it("a pergunta grava o que está escrito no botão, a partir do preço de agora", () => {
  const [a] = readDeeds("muda a consulta para 200. não, a consulta é 210", nutri)!.asks;
  expect(a.question).toBe("Qual é o preço de Consulta?");
  expect(a.options.map((o) => o.deeds?.[0])).toEqual([{ kind: "price", id: "consulta", from: 18000, to: 20000, sure: true }, { kind: "price", id: "consulta", from: 18000, to: 21000, sure: true }, undefined]);
});
it("dois itens e dois valores: cada botão diz o item e o valor", () => {
  expect(brief(readDeeds("muda a torta para 90 ou 100", doces), doces)).toBe("?Torta de limão: R$ 90,00|Torta de limão: R$ 100,00|Torta de morango: R$ 90,00|Torta de morango: R$ 100,00|Ver meus itens|Deixar como está");
});
it("o valor que ficou sem lugar vai junto do aviso", () => {
  const r = readDeeds("muda a consulta para 200 e coloca 45 no cupom", nutri)!;
  expect([brief(r, nutri), r.left]).toEqual(["Consulta=200; ~", ["R$\u00a045,00"]]);
});

const kits = place([item("Kit 10 lanches", 12), item("Combo 2 pizzas", 90), item("Barra 100% cacau", 15), item("Pacote 10 sessões", 35), item("Bolo", 40)], { serves: false });
table("número do nome não é preço", kits, [
  ["coloca 13 no kit 10 lanches", "Kit 10 lanches=13"],
  ["esconde o combo 2 pizzas", "-Combo 2 pizzas"],
  ["muda o combo 2 pizzas para 95", "Combo 2 pizzas=95"],
  ["Mude Pacote 10 sessões para R$ 40", "Pacote 10 sessões=40"],
  ["Mude Barra 100% cacau para R$ 16", "Barra 100% cacau=16"],
]);
table("número do nome num item novo", nutri, [
  ["coloca pacote 5 sessões 400", "novo Pacote 5 sessões 400"],
  ["cadastra pacote 5 sessões 400", "novo Pacote 5 sessões 400"],
  ["cadastra 10 consultas por 900", "novo 10 consultas 900"],
  ["coloca pacote de 4 sessões por 600", "novo Pacote de 4 sessões 600"],
]);
it("todo exemplo é lido como uma ordem só, no item certo", () => {
  for (const p of [kits, nutri, doces, pet, place([item("Kit 10 lanches", 12), item("Bolo", 40)], { serves: false, agenda: false }), place([item("Retorno 30 dias", 80)], { agenda: false })])
    for (const e of orderExamples(p)) {
      const r = readDeeds(e.text, p)!;
      expect(r && !r.missed && r.deeds.length + r.asks.length, `${e.text}: ${brief(r, p)}`).toBe(1);
    }
});

table("coloca + nome de um item e mais uma palavra: item novo primeiro", barbeiro, [
  ["Coloca corte infantil 30", "?Colocar Corte infantil por R$ 30,00|Mudar Corte para R$ 30,00|Deixar como está"],
  ["coloca corte infantil por 30", "?Colocar Corte infantil por R$ 30,00|Mudar Corte para R$ 30,00|Deixar como está"],
  ["coloca barba com toalha quente 40", "?Colocar Barba com toalha quente por R$ 40,00|Mudar Barba para R$ 40,00|Deixar como está"],
  ["coloca o corte 40", "Corte=40"],
  ["coloca corte 40", "Corte=40"],
]);
table("o mesmo em outros ramos", nutri, [
  ["coloca consulta infantil 220", "?Colocar Consulta infantil por R$ 220,00|Mudar Consulta para R$ 220,00|Deixar como está"],
  ["adiciona consulta em casa 250", "novo Consulta em casa 250"],
]);
table("doces", doces, [["coloca brownie recheado 12", "?Colocar Brownie recheado por R$ 12,00|Mudar Brownie para R$ 12,00|Deixar como está"], ["coloca brigadeiro gourmet 5", "?Colocar Brigadeiro gourmet por R$ 5,00|Abrir Brigadeiro|Deixar como está"]]);
table("pet", pet, [["coloca banho em gato 70", "?Colocar Banho em gato por R$ 70,00|Mudar Banho para R$ 70,00|Deixar como está"]]);

const hidden = place([...nutri.items, item("Drenagem", 90, { on: false }), item("Acompanhamento gold", 200, { on: false, lock: "month" })]);
table("item escondido não fica escondido calado", hidden, [
  ["coloca drenagem 90", "?Mostrar|Deixar como está"],
  ["coloca drenagem 100", "?Mostrar por R$ 100,00|Deixar como está"],
  ["mostra a bioimpedância por 70", "?Mostrar por R$ 70,00|Deixar como está"],
  ["mostra a bioimpedância por 60", "?Mostrar|Deixar como está"],
  ["muda a drenagem para 90", "=Drenagem já custa R$ 90,00, mas está escondido."],
  ["cadastra acompanhamento gold 3 meses 600", "?Mostrar|Abrir Acompanhamento gold|Deixar como está"],
]);
