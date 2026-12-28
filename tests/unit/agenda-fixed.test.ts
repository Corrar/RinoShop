import { describe, expect, it } from "vitest";
import { classBusy, fixedBlocks, renamedTeachers, weeklyBusy } from "@/lib/agenda-fixed";
import { windowOf } from "@/lib/calendar-grid";

const BIA = { id: "bia", name: "Bia Souza", days: [1, 2, 3, 4, 5] };
const LEO = { id: "leo", name: "Leo", days: [2, 4, 6] };
const DAYS = windowOf("2026-12-28", 10); // segunda até 06/01
const weekly = { days: [1, 3], start: 840, end: 900, proId: "bia" as string | null, startsOn: null as string | null, endsOn: null as string | null };
const klass = { days: [2, 4], start: 1140, end: 1200, teacher: "  bia  SOUZA ", startsOn: null as string | null };
const days = (list: { day: string }[]) => list.map((b) => b.day);

describe("ocupado toda semana", () => {
  it("abre em cada dia da semana dele, virando o ano", () => {
    expect(weeklyBusy([weekly], DAYS)).toEqual(["2026-12-28", "2026-12-30", "2027-01-04", "2027-01-06"].map((day) => ({ day, start: 840, end: 900, pro: "bia" })));
    expect(weeklyBusy([{ ...weekly, proId: null }], ["2026-12-28"])).toEqual([{ day: "2026-12-28", start: 840, end: 900, pro: null }]);
  });
  it("respeita o começo e o fim, os dois incluídos", () => {
    expect(days(weeklyBusy([{ ...weekly, startsOn: "2026-12-30", endsOn: "2027-01-04" }], DAYS))).toEqual(["2026-12-30", "2027-01-04"]);
    expect(weeklyBusy([{ ...weekly, endsOn: "2026-12-27" }], DAYS)).toEqual([]);
  });
});

describe("turma ocupa o professor", () => {
  it("pelo nome cadastrado na agenda, sem ligar para maiúscula, acento e espaço", () => {
    expect(classBusy([klass], [BIA, LEO], DAYS)).toEqual(["2026-12-29", "2026-12-31", "2027-01-05"].map((day) => ({ day, start: 1140, end: 1200, pro: "bia" })));
    expect(classBusy([{ ...klass, teacher: "Léo" }], [BIA, LEO], ["2026-12-29"])[0].pro).toBe("leo");
  });
  it("sem professor, ou professor fora da agenda, não tira horário de ninguém", () => {
    expect(classBusy([{ ...klass, teacher: "" }, { ...klass, teacher: "Zeca" }], [BIA, LEO], DAYS)).toEqual([]);
  });
  it("escola que ainda não cadastrou professores tem uma agenda só: a turma ocupa ela inteira", () => {
    expect(classBusy([{ ...klass, teacher: "" }], [], ["2026-12-29"])).toEqual([{ day: "2026-12-29", start: 1140, end: 1200, pro: null }]);
  });
  it("só depois de começar; nome igual em dois ocupa os dois", () => {
    expect(days(classBusy([{ ...klass, startsOn: "2027-01-01" }], [BIA], DAYS))).toEqual(["2027-01-05"]);
    expect(classBusy([klass], [BIA, { ...BIA, id: "bia2" }], ["2026-12-29"]).map((b) => b.pro)).toEqual(["bia", "bia2"]);
  });
});

describe("o nome do professor mudou na agenda", () => {
  const t = (id: string, teacher: string) => ({ id, teacher });
  it("as turmas dele acompanham, sem ligar para maiúscula, acento e espaço; as outras ficam", () => {
    expect(renamedTeachers([t("a", " bia  SOUZA"), t("b", "Leo"), t("c", ""), t("d", "Zeca")], [BIA, LEO], [{ ...BIA, name: "Bia Lima" }, LEO])).toEqual([{ id: "a", teacher: "Bia Lima" }]);
  });
  it("trocar os nomes entre dois não mistura as turmas", () => {
    expect(renamedTeachers([t("a", "Bia Souza"), t("b", "Leo")], [BIA, LEO], [{ ...BIA, name: "Leo" }, { ...LEO, name: "Bia Souza" }])).toEqual([{ id: "a", teacher: "Leo" }, { id: "b", teacher: "Bia Souza" }]);
  });
  it("nome que era de dois, professor que saiu ou nada mudou: não mexe", () => {
    expect(renamedTeachers([t("a", "Bia Souza")], [BIA, { ...BIA, id: "bia2" }], [{ ...BIA, name: "Bia Lima" }, { ...BIA, id: "bia2" }])).toEqual([]);
    expect(renamedTeachers([t("a", "Bia Souza")], [BIA, LEO], [LEO])).toEqual([]);
    expect(renamedTeachers([t("a", "bia souza")], [BIA], [BIA])).toEqual([]);
  });
});

describe("aulas que se repetem, na agenda da loja", () => {
  const w = { id: "w1", note: "", ...weekly };
  const k = { id: "t1", name: "Básico 1", productId: "p1", course: "Inglês", ...klass };
  it("um bloco por dia, com o nome da aula e onde mudar", () => {
    expect(fixedBlocks([w], [k], [BIA, LEO], ["2026-12-28", "2026-12-29"])).toEqual([
      { id: "fixo:w1:2026-12-28:bia", day: "2026-12-28", endDay: "2026-12-28", start: 840, end: 900, proId: "bia", note: "Ocupado", fixed: { kind: "weekly", href: "/painel/aulas#ocupado" } },
      { id: "turma:t1:2026-12-29:bia", day: "2026-12-29", endDay: "2026-12-29", start: 1140, end: 1200, proId: "bia", note: "Inglês, Básico 1", fixed: { kind: "class", href: "/painel/produtos/p1#turmas" } },
    ]);
    expect(fixedBlocks([{ ...w, note: "Particular" }], [], [BIA], ["2026-12-28"])[0].note).toBe("Particular");
  });
  it("mostra exatamente o que tira horário da vitrine", () => {
    const seen = fixedBlocks([w, { ...w, id: "w2", proId: null }], [k, { ...k, id: "t2", teacher: "Zeca" }], [BIA, LEO], DAYS).map((b) => ({ day: b.day, start: b.start, end: b.end, pro: b.proId }));
    expect(seen).toEqual([...weeklyBusy([weekly, { ...weekly, proId: null }], DAYS), ...classBusy([klass, { ...klass, teacher: "Zeca" }], [BIA, LEO], DAYS)]);
  });
});
