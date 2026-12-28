/** Curso na vitrine: cartão, valores, turmas e o que a barra oferece. */
import { describe, expect, it } from "vitest";
import {
  bagless,
  classStarts,
  courseFees,
  courseMonthly,
  courseRows,
  courseSeats,
  courseShareText,
  enrollLabel,
  flexText,
  openClasses,
  noClassText,
  isCourseItem,
  trialHint,
  trialLabel,
  trialOffered,
} from "@/components/site/store/course-text";
import type { ClassView, StoreCourse } from "@/lib/courses-server";
import type { Course } from "@/lib/course";

const course = (c: Partial<Course> = {}): Course => ({ format: "CLASS", enrollFee: 5000, material: 18000, months: 12, trial: true, trialLessons: 1, trialDays: 30, trialMissCounts: true, trialInClass: true, whoBooks: "SCHOOL", lessonMin: 60, lessonsMonth: null, ...c });
const klass = (id: string, seatsLeft: number, c: Partial<ClassView> = {}): ClassView => ({ id, name: `Turma ${id}`, days: [2, 4], start: 1140, end: 1230, when: "Ter e qui, 19:00 às 20:30", seatsLeft, teacher: "", startsOn: null, open: true, ...c });
const offer = (classes: ClassView[], c?: Partial<Course>): StoreCourse => ({ course: course(c), classes });
/** money() separa com U+00A0 */
const plain = (s: string | null) => s?.replace(/\u00a0/g, " ") ?? null;

describe("cartão do curso", () => {
  it("mostra o valor por mês, sem centavos zerados", () => {
    expect(plain(courseMonthly(25000))).toBe("R$ 250/mês");
    expect(plain(courseMonthly(25050))).toBe("R$ 250,50/mês");
  });
  it("sem valor cadastrado não promete curso grátis", () => {
    expect(courseMonthly(0)).toBe("Mensalidade a combinar");
  });
  it("matrícula e material ficam à parte, e só o que existe", () => {
    expect(plain(courseFees(course()))).toBe("Matrícula R$ 50 · Material R$ 180");
    expect(plain(courseFees(course({ material: null })))).toBe("Matrícula R$ 50");
    expect(courseFees(course({ enrollFee: null, material: null }))).toBe("");
  });
  it("só fala de vagas quando está acabando", () => {
    expect(courseSeats(offer([klass("a", 12)]))).toBeNull();
    expect(courseSeats(offer([klass("a", 3)]))).toEqual({ text: "Restam 3 vagas", full: false });
    expect(courseSeats(offer([klass("a", 1), klass("b", 0)]))).toEqual({ text: "Última vaga", full: false });
    // sobra lugar em outra turma: o curso não está acabando
    expect(courseSeats(offer([klass("a", 1), klass("b", 10)]))).toBeNull();
    expect(courseSeats(offer([klass("a", 0)]))).toEqual({ text: "Turma cheia", full: true });
    expect(courseSeats(offer([klass("a", 0), klass("b", 0)]))).toEqual({ text: "Turmas cheias", full: true });
  });
  it("turma fechada não conta, e curso flexível não tem vaga", () => {
    expect(courseSeats(offer([klass("a", 2, { open: false }), klass("b", 20)]))).toBeNull();
    expect(courseSeats(offer([klass("a", 2, { open: false })]))).toBeNull();
    expect(courseSeats(offer([], { format: "FLEX", lessonsMonth: 8 }))).toBeNull();
  });
});

describe("tela do curso", () => {
  it("cada valor na sua linha, com quando se paga", () => {
    const rows = courseRows(25000, course()).map((r) => [r.label, plain(r.value), r.note]);
    expect(rows).toEqual([
      ["Mensalidade", "R$ 250", "por mês"],
      ["Matrícula", "R$ 50", "uma vez"],
      ["Material", "R$ 180", "uma vez"],
      ["Duração do curso", "12 meses", undefined],
    ]);
    expect(courseRows(0, course({ enrollFee: null, material: null, months: 1 })).map((r) => r.value)).toEqual(["A combinar", "1 mês"]);
  });
  it("diz como são as aulas do pacote flexível", () => {
    expect(flexText(course({ format: "FLEX", lessonsMonth: 8 }))).toBe("8 aulas de 1 hora por mês, nos horários que você escolher");
    expect(flexText(course({ format: "FLEX", lessonsMonth: 1, lessonMin: 90 }))).toBe("1 aula de 1 hora e meia por mês, no horário que você escolher");
    expect(flexText(course({ format: "FLEX", lessonsMonth: 4, lessonMin: 45 }))).toBe("4 aulas de 45 minutos por mês, nos horários que você escolher");
    expect(flexText(course())).toBeNull();
  });
  it("só mostra turma que recebe matrícula", () => {
    expect(openClasses(offer([klass("a", 2), klass("b", 2, { open: false })])).map((c) => c.id)).toEqual(["a"]);
  });
  it("só avisa o começo quando ele ainda vem", () => {
    expect(classStarts("2027-02-08", "2026-12-28")).toBe("Começa em 08/02");
    expect(classStarts("2026-12-28", "2026-12-28")).toBeNull();
    expect(classStarts(null, "2026-12-28")).toBeNull();
  });
  it("turma cheia troca a matrícula pela lista de espera", () => {
    expect(enrollLabel(null)).toBe("Quero me matricular");
    expect(enrollLabel(klass("a", 1))).toBe("Quero me matricular");
    expect(enrollLabel(klass("a", 0))).toBe("Entrar na lista de espera");
  });
  it("experimental só quando a escola liga e há lugar", () => {
    expect(trialOffered(offer([klass("a", 1), klass("b", 0)]))).toBe(true);
    expect(trialOffered(offer([klass("a", 0)]))).toBe(false);
    expect(trialOffered(offer([klass("a", 5)], { trial: false }))).toBe(false);
    expect(trialOffered(offer([], { format: "FLEX", lessonsMonth: 4 }))).toBe(true);
    expect(trialOffered(offer([]))).toBe(false);
  });
  it("experimental individual não depende de turma", () => {
    expect(trialOffered(offer([klass("a", 0)], { trialInClass: false }))).toBe(true);
    expect(trialOffered(offer([], { trialInClass: false }))).toBe(true);
  });
  it("diz quantas são, de quanto tempo, o prazo e quem marca", () => {
    expect(trialLabel(1)).toBe("Aula experimental grátis");
    expect(trialLabel(6)).toBe("6 aulas experimentais grátis");
    expect(trialHint(course({ trialLessons: 6, trialInClass: false, whoBooks: "STUDENT" }))).toBe("1 hora cada, em até 30 dias. Você escolhe os horários.");
    expect(trialHint(course({ trialLessons: 6, trialInClass: false, whoBooks: "SCHOOL", trialDays: null, lessonMin: 45 }))).toBe("45 minutos cada. Você diz quando pode e a escola marca.");
    expect(trialHint(course({ trialLessons: 2, trialInClass: true, whoBooks: "STUDENT", trialDays: 15 }))).toBe("Dentro da turma, em até 15 dias.");
    // uma só: o prazo não muda nada para quem lê
    expect(trialHint(course({ trialLessons: 1, trialInClass: false, whoBooks: "STUDENT" }))).toBe("1 hora. Você escolhe o horário.");
    expect(trialHint(course({ trialLessons: 1, trialInClass: true }))).toBe("Dentro da turma.");
  });
  it("sem turma aberta, diz por quê", () => {
    expect(noClassText(offer([]))).toBe("A escola ainda não abriu turmas deste curso.");
    expect(noClassText(offer([klass("a", 5, { open: false })]))).toBe("Nenhuma turma recebe matrícula agora.");
    expect(noClassText(offer([klass("a", 0)]))).toBeNull();
    expect(noClassText(offer([], { format: "FLEX", lessonsMonth: 4 }))).toBeNull();
  });
  it("compartilha com o valor por mês", () => {
    expect(plain(courseShareText("Inglês", 25000, "Escola Exemplo"))).toBe("Inglês por R$ 250/mês · Escola Exemplo, no Vitraa");
    expect(courseShareText("Inglês", 0, "Escola Exemplo")).toBe("Inglês · Escola Exemplo, no Vitraa");
  });
});

describe("curso e sacola", () => {
  it("curso nunca tem o + da sacola; produto comum continua como era", () => {
    expect(isCourseItem({ course: offer([]) })).toBe(true);
    expect(isCourseItem({})).toBe(false);
  });
  it("loja só com cursos não fala de sacola", () => {
    expect(bagless([{ course: offer([]) }])).toBe(true);
    expect(bagless([{ course: offer([]) }, {}])).toBe(false);
    expect(bagless([])).toBe(true);
  });
});
