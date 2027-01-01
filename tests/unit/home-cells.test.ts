/** Os números do Início: só os que dizem algo e que a tela ainda não mostrou */
import { describe, expect, it } from "vitest";
import { shownCells, type HomeCell } from "@/lib/home-kit";

const cell = (key: HomeCell["key"], value: number): HomeCell => ({ key, label: key, value, href: "/painel" });
const keys = (c: HomeCell[]) => c.map((x) => x.key);

describe("shownCells", () => {
  it("zero não ocupa lugar", () => {
    expect(keys(shownCells([cell("new", 0), cell("preparing", 2), cell("ready", 0)], { lead: null, waiting: false }))).toEqual(["preparing"]);
    expect(shownCells([cell("new", 0), cell("preparing", 0)], { lead: null, waiting: false })).toEqual([]);
  });
  it("quem já está na lista de cima não vira número embaixo", () => {
    expect(keys(shownCells([cell("clients", 4), cell("dueTomorrow", 2), cell("new", 1)], { lead: "period", waiting: true }))).toEqual(["dueTomorrow"]);
    expect(keys(shownCells([cell("clients", 2), cell("free", 6), cell("back", 1)], { lead: "agenda", waiting: false }))).toEqual(["back"]);
    expect(keys(shownCells([cell("dueToday", 1), cell("dueTomorrow", 1), cell("dueWeek", 2)], { lead: "preorder", waiting: false }))).toEqual(["dueWeek"]);
  });
  it("sem o bloco na tela, o número fica", () => {
    expect(keys(shownCells([cell("clients", 4), cell("new", 1)], { lead: null, waiting: false }))).toEqual(["clients", "new"]);
  });
  it("encomenda da semana igual ao que já está na lista não se repete", () => {
    expect(shownCells([cell("dueToday", 1), cell("dueTomorrow", 1), cell("dueWeek", 2)], { lead: "preorder", waiting: false, listed: 2 })).toEqual([]);
  });
});
