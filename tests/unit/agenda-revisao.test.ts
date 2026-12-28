import { describe, expect, it } from "vitest";
import { blockText, blockWho } from "@/lib/agenda-board";
import { keepProIds } from "@/lib/booking";

const pro = (id: string, name: string) => ({ id, name, days: [1] });

describe("profissional cadastrada de novo", () => {
  it("fica com o código antigo pelo nome; quem é nova ou só mudou de nome não muda", () => {
    const old = [pro("ana", "Ana"), pro("bia", "Bia")];
    const ids = (next: ReturnType<typeof pro>[]) => keepProIds(next, old).map((p) => p.id);
    expect(ids([pro("bia", "Bia"), pro("p1", " ana")])).toEqual(["bia", "ana"]);
    expect(ids([pro("ana", "Ana"), pro("bia", "Bia"), pro("p1", "Ana")])).toEqual(["ana", "bia", "p1"]);
    expect(ids([pro("ana", "Aline"), pro("p1", "Carla")])).toEqual(["ana", "p1"]);
    expect(ids([pro("p1", "Ana"), pro("p2", "Ana")])).toEqual(["ana", "p2"]);
  });
});

describe("folga de quem saiu da agenda", () => {
  it("não aparece como folga de todas", () => {
    const pros = [pro("ana", "Ana"), pro("bia", "Bia")];
    const b = { id: "1", day: "2027-03-12", endDay: "2027-03-12", start: 0, end: 1440, proId: "carla", note: "Férias" };
    expect(blockWho(b, pros)).toBe("de quem saiu da agenda");
    expect(blockText(b, pros)).toBe("Férias, 12/03, dia inteiro, de quem saiu da agenda");
    expect(blockWho({ ...b, proId: null }, pros)).toBe("todas as pessoas");
    expect(blockWho({ ...b, proId: "ana" }, pros)).toBe("Ana");
    // uma pessoa só não precisa do nome; sem ninguém cadastrado, o bloqueio vale para a loja
    expect(blockWho({ ...b, proId: "ana" }, [pros[0]])).toBeNull();
    expect(blockWho(b, [pros[0]])).toBe("de quem saiu da agenda");
    expect(blockWho(b, [])).toBeNull();
  });
});
