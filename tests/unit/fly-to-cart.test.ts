import { describe, expect, it } from "vitest";
import { flightPlan, keepScroll, rollValue, restingBox } from "@/components/site/cart/fly-to-cart";

const box = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });

describe("flightPlan: item voando até a sacola", () => {
  // arte do produto no topo da folha (celular) → ícone da sacola na barra do rodapé
  const art = box(0, 80, 390, 300);
  const bag = box(28, 790, 28, 28);

  it("sai do centro da arte e chega no centro do ícone da sacola", () => {
    const f = flightPlan(art, bag);
    expect(f.x).toBe(195 - f.size / 2);
    expect(f.y).toBe(230 - f.size / 2);
    expect(f.dx).toBe(42 - 195);
    expect(f.dy).toBe(804 - 230);
  });

  it("miniatura de tamanho fixo (não a arte inteira) que encolhe até o ícone", () => {
    expect(flightPlan(art, bag).size).toBe(84);
    expect(flightPlan(box(0, 0, 40, 40), bag).size).toBe(52);
    const f = flightPlan(art, bag);
    expect(f.endScale).toBeCloseTo(22 / 84);
  });

  it("dá um pulinho para cima antes de cair na sacola (estilo iFood)", () => {
    const f = flightPlan(art, bag);
    expect(f.hop).toBeGreaterThanOrEqual(36);
    expect(f.hop).toBeLessThanOrEqual(96);
  });

  it("sacola acima (painel do desktop): pulinho mínimo", () => {
    expect(flightPlan(box(400, 500, 300, 300), box(1300, 100, 60, 28)).hop).toBe(24);
  });

  it("quanto mais longe, mais demora, dentro de um limite", () => {
    const near = flightPlan(box(0, 700, 80, 80), bag).duration;
    const far = flightPlan(art, bag).duration;
    expect(near).toBeGreaterThanOrEqual(480);
    expect(far).toBeGreaterThan(near);
    expect(flightPlan(box(0, 0, 80, 80), box(5000, 5000, 20, 20)).duration).toBe(820);
  });
});

describe("rollValue: total da sacola rolando até o novo valor", () => {
  it("começa no valor antigo e termina no novo", () => {
    expect(rollValue(19, 28, 0)).toBe(19);
    expect(rollValue(19, 28, 1)).toBe(28);
  });
  it("arredonda para centavos e anda mais rápido no começo", () => {
    const half = rollValue(10, 20, 0.5);
    expect(half).toBeGreaterThan(15);
    expect(Math.round(half * 100) / 100).toBe(half);
  });
  it("fora do intervalo fica preso nas pontas", () => {
    expect(rollValue(10, 20, -1)).toBe(10);
    expect(rollValue(10, 20, 2)).toBe(20);
  });
});

describe("restingBox", () => {
  const box = (top: number) => ({ left: 20, right: 48, top, bottom: top + 28, width: 28, height: 28 });
  it("barra ainda subindo (primeiro item) conta como já no pé da tela", () => expect(restingBox(box(954), 933)).toMatchObject({ left: 20, top: 881, bottom: 909 }));
  it("sacola à vista fica como está; o que passou longe do pé também", () => {
    expect(restingBox(box(876), 933).top).toBe(876);
    expect(restingBox(box(2000), 933).top).toBe(2000);
  });
});

describe("a cópia que voa", () => {
  it("mostra a foto à vista: a fila copiada fica rolada como a da tela", () => {
    const part = (scrollLeft = 0) => ({ scrollLeft });
    const tree = (...parts: { scrollLeft: number }[]) => ({ querySelectorAll: () => parts }) as unknown as Element;
    const copy = [part(), part(), part()];
    const set = keepScroll(tree(part(), part(840), part()), tree(...copy));
    // fora da página a cópia não rola: só quando `set` é chamado
    expect(copy.map((x) => x.scrollLeft)).toEqual([0, 0, 0]);
    set();
    expect(copy.map((x) => x.scrollLeft)).toEqual([0, 840, 0]);
  });
});
