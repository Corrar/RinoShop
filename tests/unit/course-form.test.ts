/** Cadastro de curso ("Por mês"): o que a loja digita vira o Course que vai para o servidor. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { chargeOptions, chargeTrade } from "@/lib/charge-mode";
import { NO_MONTH_WAYS, monthWays } from "@/lib/trade-fill";
import { parseCourse } from "@/lib/course";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }), usePathname: () => "/painel/produtos/novo", useSearchParams: () => new URLSearchParams() }));

import { COURSE_FIELD, courseCharge, coursePreview, emptyCourse, helpSteps, readCourse, resolveCourse, wayName, wayOptions, wholeNumber, type CourseForm } from "@/components/painel/charge/course";
import { PRICE, resolveCharge } from "@/components/painel/charge/form";
import { ProductForm, type ProductFormData } from "@/components/painel/product-form";

const flat = (s: string) => s.replaceAll("\u00a0", " ");
const form = (o: Partial<CourseForm> = {}): CourseForm => ({ ...emptyCourse(), on: true, price: "250", ...o });
const good = (f: CourseForm) => {
  const r = resolveCourse(f);
  if (!r.ok) throw new Error(JSON.stringify(r.errors));
  return r;
};

describe("resolveCourse", () => {
  it("em turmas: valor por mês, matrícula, material e duração", () => {
    const r = good(form({ enrollFee: "50", material: "180,00", months: "12", trial: true }));
    expect(r.price).toBe(25_000);
    expect(r.course).toEqual({ format: "CLASS", enrollFee: 5000, material: 18_000, months: 12, trial: true, trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: true, whoBooks: "SCHOOL", lessonMin: 60, lessonsMonth: null });
  });

  it("horário flexível leva aulas por mês e duração da aula; em turmas eles ficam de fora", () => {
    const f = form({ format: "FLEX", lessonsMonth: "8", lessonMin: 45 });
    expect(good(f).course).toMatchObject({ format: "FLEX", lessonsMonth: 8, lessonMin: 45 });
    expect(good({ ...f, format: "CLASS" }).course).toMatchObject({ format: "CLASS", lessonsMonth: null });
  });

  it("o que sai daqui passa inteiro pela limpeza do servidor", () => {
    for (const f of [form(), form({ enrollFee: "10.000,00", material: "0,01", months: "120" }), form({ format: "FLEX", lessonsMonth: "31", lessonMin: 120, trial: true })]) {
      const { course } = good(f);
      expect(parseCourse(JSON.parse(JSON.stringify(course)))).toEqual(course);
    }
  });

  it("em branco ou zero não tem matrícula nem material", () => {
    expect(good(form({ enrollFee: "0", material: " " })).course).toMatchObject({ enrollFee: null, material: null, months: null });
  });

  it("diz o que falta, junto do campo", () => {
    const wrong = (o: Partial<CourseForm>) => {
      const r = resolveCourse(form(o));
      return r.ok ? {} : r.errors;
    };
    expect(wrong({ price: "" })).toEqual({ [PRICE]: "Coloque o valor por mês." });
    expect(wrong({ price: "0" })).toEqual({ [PRICE]: "O valor por mês precisa ser maior que zero." });
    expect(Object.keys(wrong({ price: "abc" }))).toEqual([PRICE]);
    // o servidor jogaria fora sem avisar: a tela avisa antes
    expect(wrong({ enrollFee: "10.000,01" })[COURSE_FIELD.enrollFee]).toContain("10.000");
    expect(Object.keys(wrong({ material: "x" }))).toEqual([COURSE_FIELD.material]);
    expect(Object.keys(wrong({ format: "FLEX", lessonsMonth: "" }))).toEqual([COURSE_FIELD.lessonsMonth]);
    expect(wrong({ format: "CLASS", lessonsMonth: "" })).toEqual({});
  });
});

describe("abrir, trocar e mostrar", () => {
  it("curso salvo volta igual", () => {
    const saved = { price: 25_000, course: { format: "FLEX", enrollFee: 5000, material: null, months: 6, trial: true, trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: false, whoBooks: "SCHOOL", lessonMin: 90, lessonsMonth: 8 } };
    const f = readCourse(saved);
    expect(f).toMatchObject({ on: true, enrollFee: "50,00", material: "", months: "6", lessonsMonth: "8", lessonMin: 90 });
    expect(good(f)).toEqual({ ok: true, price: 25_000, course: saved.course });
  });

  it("produto comum não é curso, e o preço dele não vira mensalidade", () => {
    expect(readCourse({ price: 3500, course: null })).toEqual(emptyCourse());
    expect(emptyCourse()).toEqual(emptyCourse());
  });

  it("em turmas salvo: ao trocar para flexível já vem 4 aulas", () => {
    expect(readCourse({ price: 100, course: { format: "CLASS" } }).lessonsMonth).toBe("4");
  });

  it("o preço vai como preço fixo, sem opções", () => {
    const w = courseCharge(form(), "other");
    expect(w.mode).toBe("fixed");
    expect(resolveCharge(w, [])).toEqual({ ok: true, price: 25_000, priceType: "FIXED", measure: null, options: [] });
  });

  it("prévia como o cliente vê, com o que já foi digitado", () => {
    const v = coursePreview(form({ enrollFee: "50", material: "180", months: "12", trial: true }));
    expect(flat(v.price!)).toBe("R$ 250/mês");
    expect(flat(v.fees)).toBe("Matrícula R$ 50 · Material R$ 180");
    expect(v).toMatchObject({ about: "12 meses", trial: 1 });
    expect(coursePreview(form({ trial: true, trialLessons: 6 })).trial).toBe(6);
    expect(coursePreview(form({ format: "FLEX", lessonsMonth: "8", lessonMin: 90, months: "1" })).about).toBe("8 aulas por mês, de 1h30 · 1 mês");
    expect(coursePreview(form({ format: "FLEX", lessonsMonth: "1" })).about).toBe("1 aula por mês, de 1h");
    expect(coursePreview(form({ price: "", enrollFee: "x" }))).toEqual({ price: null, fees: "", about: "", trial: 0 });
  });

  it("só número, dentro do limite", () => {
    expect([wholeNumber("12 meses", 120), wholeNumber("999", 120), wholeNumber("0", 31), wholeNumber("a", 31)]).toEqual(["12", "120", "", ""]);
  });
});

const TEACHES = { course: true, monthly: false };

describe("a escolha", () => {
  it("quem ensina vê “Por mês (curso)”, e só ele; as outras formas ficam iguais", () => {
    for (const trade of ["sweets", "food", "fashion", "retail"] as const) expect(wayOptions(trade)).toEqual(chargeOptions(trade));
    for (const trade of ["beauty", "pet", "auto", "install", "health", "project", "photo", "other"] as const) {
      const list = wayOptions(trade, TEACHES);
      expect(list.filter((o) => o.mode !== "course"), trade).toEqual(chargeOptions(trade));
      expect(list.filter((o) => o.mode === "course").map((o) => flat(o.sample)), trade).toEqual(["R$ 250/mês"]);
      expect(wayOptions(trade), trade).toEqual(chargeOptions(trade));
    }
    // a loja mudou de ramo com o curso no ar: o jeito dele continua na lista
    expect(wayOptions("food", TEACHES).map((o) => o.mode)).toContain("course");
  });

  it("nome do jeito", () => {
    expect(wayName("course", "other")).toBe("Por mês (curso)");
    expect(wayName("fixed", "other")).toBe("Preço fixo");
  });

  it("a ajuda também chega no curso, só para quem ensina", () => {
    const go = (trade: "food" | "other") => helpSteps(trade, trade === "food" ? NO_MONTH_WAYS : TEACHES).flatMap((s) => s.answers.map((a) => a.go));
    expect(go("other")).toContain("course");
    expect(go("food")).not.toContain("course");
  });
});

describe("tela", () => {
  const NEW: ProductFormData = { name: "", description: "", price: null, promoPrice: null, imageUrl: null, section: "Cursos", tags: "", available: true, stock: null, leadTimeDays: null, featured: false, requiresPrescription: false, sortOrder: 0, options: [] };
  const render = (product: Partial<ProductFormData>, slug = "servicos") =>
    renderToStaticMarkup(createElement(ProductForm, { product: { ...NEW, ...product }, sections: ["Cursos"], category: { slug, icon: "" }, kind: slug === "servicos" ? "service" : "food", trade: chargeTrade({ categorySlug: slug, offersServices: slug === "servicos" }), ways: monthWays({ name: "Escola Aurora de Inglês", tagline: null, categoryOther: null, serviceKind: null, categorySlug: slug, offersServices: slug === "servicos" }), live: true, action: async () => null }));
  const course = { format: "FLEX", enrollFee: 5000, material: 18_000, months: 12, trial: true, trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: false, whoBooks: "SCHOOL", lessonMin: 60, lessonsMonth: 8 };

  it("item novo de quem ensina oferece o curso; o de comida, não", () => {
    expect(render({})).toContain("Por mês (curso)");
    expect(render({}, "lanches")).not.toContain("Por mês (curso)");
  });

  it("curso salvo abre no formulário de curso, sem o que não vale para ele", () => {
    const html = render({ id: "p1", name: "Inglês", price: 25_000, course });
    for (const t of ["Por mês (curso)", "Valor por mês", "Matrícula", "Material", "Como são as aulas?", "Aulas por mês", "Aula experimental grátis", "não cobra", "Assim o cliente vê"]) expect(html, t).toContain(t);
    for (const t of ['name="promoPrice"', 'name="stock"', 'name="options"', "Variações e adicionais", "Quanto tempo leva?", "O preço muda pelo", "O que você precisa saber do cliente?", 'name="leadTimeDays"']) expect(html, t).not.toContain(t);
    const sent = /name="course" value="([^"]*)"/.exec(html)![1].replaceAll("&quot;", '"');
    expect(parseCourse(JSON.parse(sent))).toEqual(course);
    expect(html).toMatch(/name="durationMin" value=""/);
    expect(html).toMatch(/name="questions" value="\[\]"/);
  });

  it("em turmas não pergunta aulas por mês", () => {
    const html = render({ id: "p1", name: "Inglês", price: 25_000, course: { ...course, format: "CLASS" } });
    expect(html).not.toContain("Aulas por mês");
    expect(html).toContain("cadastra as turmas");
  });

  it("serviço comum manda o campo vazio e continua com a tela dele", () => {
    const html = render({ id: "p1", name: "Costura", price: 3500 });
    expect(html).toMatch(/name="course" value=""/);
    for (const t of ['name="promoPrice"', "Quanto tempo leva?", "Variações e adicionais"]) expect(html, t).toContain(t);
  });
});
