import { describe, expect, it } from "vitest";
import { REEL, advance, restDrums, turnDrums, type Drum } from "@/lib/reel";

const digits = (drums: Drum[]) => drums.map((d) => d.digit).join("");
/** roda até parar e devolve quanto levou */
function run(drums: Drum[], from: number, em = 64) {
  for (let t = from; t < from + 10_000; t += 16) if (!drums.map((d) => advance(d, t, em)).some((f) => f.running)) return t - from;
  throw new Error("não parou");
}
/** algarismo que aparece mais forte no instante */
const front = (d: Drum, t: number) => {
  const { cells } = advance(d, t, 64);
  return cells.indexOf(cells.reduce((a, b) => ((b?.opacity ?? 0) > (a?.opacity ?? 0) ? b : a), null));
};

describe("número que gira (tambor de algarismos)", () => {
  it("só gira o algarismo que mudou, sempre para a frente", () => {
    const drums = turnDrums(restDrums("127,00"), "127,00", "541,00", 0);
    expect(digits(drums)).toBe("54100");
    // 1→5 são 4 passos, 2→4 são 2, 7→1 passa por 8, 9, 0
    expect(drums.map((d) => d.total)).toEqual([4, 2, 4, 0, 0]);
    expect(drums.map((d) => d.done)).toEqual([false, false, false, true, true]);
  });

  it("passa pelos números do caminho e para no certo", () => {
    const [d] = turnDrums(restDrums("1"), "1", "5", 0);
    const seen = new Set<number>();
    for (let t = 0; t <= 4 * REEL.stepDur; t += 8) seen.add(front(d, t));
    expect([...seen]).toEqual([1, 2, 3, 4, 5]);
    run([d], 4 * REEL.stepDur);
    const end = advance(d, 9999, 64);
    expect(end.running).toBe(false);
    expect(end.cells.map((c) => c?.opacity ?? 0)).toEqual([0, 0, 0, 0, 0, 1, 0, 0, 0, 0]);
    expect(end.cells[5]).toMatchObject({ y: 0, scale: 1, blur: 0 });
  });

  it("cada casa começa um pouco depois da anterior", () => {
    const drums = turnDrums(restDrums("111"), "111", "222", 1000);
    expect(drums.map((d) => d.start)).toEqual([1000, 1000 + REEL.stagger, 1000 + 2 * REEL.stagger]);
  });

  it("alinha pela direita quando o número ganha ou perde casas", () => {
    const more = turnDrums(restDrums("541,00"), "541,00", "1.541,00", 0);
    expect(more.map((d) => d.from)).toEqual([0, 5, 4, 1, 0, 0]);
    expect(more.map((d) => d.done)).toEqual([false, true, true, true, true, true]);
    const less = turnDrums(restDrums("1.541,00"), "1.541,00", "0,00", 0);
    expect(digits(less)).toBe("000");
    expect(less[0].from).toBe(1);
  });

  it("mudou no meio do giro: continua de onde estava, sem pular", () => {
    let drums = turnDrums(restDrums("1"), "1", "8", 0);
    advance(drums[0], 400, 64);
    const at = drums[0].pos;
    expect(at).toBeGreaterThan(1);
    expect(at).toBeLessThan(8);
    drums = turnDrums(drums, "8", "9", 400);
    expect(drums[0]).toMatchObject({ carried: true, start: 400, digit: 9 });
    expect(drums[0].from).toBeCloseTo(at, 6);
    expect(advance(drums[0], 401, 64).running).toBe(true);
    expect(drums[0].pos).toBeCloseTo(at, 1);
  });

  it("arrastar rápido por todos os dias termina no último valor", () => {
    const values = ["0,00", "87,00", "1.254,90", "0,00", "382,00", "541,00"];
    let text = values[0];
    let drums = restDrums(text);
    let t = 0;
    for (const v of values.slice(1)) {
      drums = turnDrums(drums, text, v, t);
      text = v;
      for (let k = 0; k < 4; k++) drums.forEach((d) => advance(d, (t += 5), 64));
    }
    expect(run(drums, t)).toBeLessThan(2600);
    expect(digits(drums)).toBe("54100");
    drums.forEach((d) => expect(advance(d, t + 9999, 64).cells[d.digit]).toMatchObject({ opacity: 1, scale: 1, y: 0 }));
  });
});
