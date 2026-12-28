import "server-only";
import { createHmac } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { productsOutsidePlan, visibleStoreWhere } from "./billing";
import { classWhen, parseCourse } from "./course";
import { seatsUsed, takenSeats } from "./courses-server";
import { db } from "./db";
import { EnrollError, inStore, isCustomer, limit, limitAnswers, NOT_FOUND, OfferChangedError, slotNow, validId, type Reader, type Tx } from "./enrollment-access";
import {
  canCustomerCancel,
  ENROLL_REPLY_MAX,
  isLiveEnrollment,
  lessonCancelable,
  lessonUse,
  LIVE_ENROLL_STATUS,
  offerSeen,
  samePerson,
  type EnrollInput,
  type EnrollKind,
  type EnrollStatus,
  type LessonStatus,
  type TrialRequest,
} from "./enrollment";
import { agendaOf, agendaSelect, boardLessons, placeTrial, scheduleOf, type BoardLessons } from "./lesson-booking";
import { FORGET_SCHEDULE, offerLive, parseOffers } from "./lesson-context";
import { DEFAULT_RULES, parseAvailability, trialUse, type Availability } from "./lesson-rules";
import { acceptingNow } from "./order-pause";
import { bookingOf, hashOrderToken } from "./orders";
import { parseSlot, slotDay, slotPassed } from "./preferred-slot";
import { storeZone, type StoreZone } from "./store-zone";
import { mobileForms } from "./utils";

export { EnrollError, OfferChangedError };
export type { BoardLessons };
export type { DayTimes } from "./lesson-choices";

/**
 * Pedir, acompanhar e responder matrícula e experimental (regras e textos em enrollment.ts; as aulas em
 * lesson-booking.ts; avisos em enrollment-notify.ts).
 */

/** Turma cheia: a tela oferece a lista de espera */
export class ClassFullError extends EnrollError {
  constructor() {
    super("Esta turma acabou de encher. Você pode entrar na lista de espera.");
  }
}

/** Segredo do link do aluno, como em orderToken, com prefixo próprio (a mesma chave não abre um pedido) */
export const enrollToken = (idemKey: string) =>
  createHmac("sha256", process.env.AUTH_SECRET ?? "").update(`enroll-link:${idemKey}`).digest("base64url").slice(0, 24);

/* ------------------------------ limites ------------------------------ */

const DAY = 86_400;
/** por hora, por pessoa (conta ou IP). Sem IP confiável todos dividem a mesma chave: teto maior */
const PER_PERSON = 10;
const PER_PERSON_SHARED = 60;
/** por hora, por IP, só para quem tem conta: criar contas novas não multiplica o limite */
const PER_IP = 30;
const PER_PHONE_DAY = 10;
const PER_STORE_DAY = 200;
/** respostas por hora: cada uma avisa o aluno */
const ANSWERS_EACH = 10;

/* ------------------------------ pedir ------------------------------ */

type Asked = Pick<EnrollInput, "storeId" | "productId" | "classId">;

/** Curso e turma como estão agora. Conferido no banco: a página pode estar aberta há horas */
async function findOffer(tx: Reader, visible: Prisma.StoreWhereInput, i: Asked, kind: EnrollKind) {
  const store = await tx.store.findFirst({ where: { AND: [visible, { id: i.storeId }] }, select: { id: true, acceptingOrders: true, pausedUntil: true, ...agendaSelect } });
  if (!store) throw new EnrollError("Esta escola não está disponível agora.");
  if (!acceptingNow(store)) throw new EnrollError("A escola pausou os pedidos pelo app por enquanto.");
  const product = await tx.product.findFirst({ where: { id: i.productId, storeId: i.storeId, available: true }, select: { id: true, name: true, price: true, course: true } });
  const course = parseCourse(product?.course);
  if (!product || !course) throw new EnrollError("Este curso não está mais disponível. Atualize a página.");
  // experimental individual num curso de turmas também não tem turma
  if (course.format === "FLEX" || (kind === "TRIAL" && course.trial && !course.trialInClass)) return { store, product, course, klass: null, seatsLeft: Infinity };
  const klass = i.classId ? await tx.courseClass.findFirst({ where: { id: i.classId, productId: product.id, storeId: i.storeId } }) : null;
  if (!klass) throw new EnrollError(i.classId ? "Esta turma não existe mais. Escolha outra." : "Escolha a turma.");
  if (!klass.open) throw new EnrollError("Esta turma não recebe matrícula nova. Escolha outra.");
  return { store, product, course, klass, seatsLeft: klass.seats - ((await takenSeats(tx, [klass.id])).get(klass.id) ?? 0) };
}
type Offer = Awaited<ReturnType<typeof findOffer>>;

/** A mesma pessoa (nome, com o mesmo telefone ou conta) já tem isto neste curso? */
async function already(tx: Tx, i: Asked & { studentName: string; phone: string }, userId: string | null, kind: EnrollKind): Promise<boolean> {
  const rows = await tx.enrollment.findMany({
    where: {
      storeId: i.storeId,
      productId: i.productId,
      kind,
      // experimental: um pacote só, mesmo depois de dado. Desistiu ou foi recusado antes da primeira aula: pode pedir de novo
      ...(kind === "ENROLL" ? { status: { in: LIVE_ENROLL_STATUS } } : { AND: [{ OR: [{ status: { notIn: ["DECLINED", "CANCELLED"] } }, { lessons: { some: { status: { not: "CANCELLED" } } } }] }] }),
      OR: [{ customerPhone: { in: [i.phone, ...mobileForms(i.phone)] } }, ...(userId ? [{ userId }] : [])],
    },
    select: { studentName: true },
  });
  return rows.some((r) => samePerson(r.studentName, i.studentName));
}

/** linked: ficou ligado a uma conta */
export type PlacedEnrollment = { id: string; token: string; created: boolean; linked: boolean; status: EnrollStatus };

type Decided = Partial<Prisma.EnrollmentUncheckedCreateInput> & { status: string };

/** O caminho comum da matrícula e da experimental: reenvio, limites, trava da loja e gravação */
async function place(
  kind: EnrollKind,
  input: EnrollInput | TrialRequest,
  userId: string | null,
  who: string,
  ip: string | undefined,
  /** dentro da trava: vaga ou horário */
  decide: (tx: Tx, offer: Offer) => Promise<Decided>,
): Promise<PlacedEnrollment> {
  const token = enrollToken(input.idemKey);
  const before = async (): Promise<PlacedEnrollment | null> => {
    const e = await db.enrollment.findUnique({ where: { idemKey: input.idemKey }, select: { id: true, userId: true, storeId: true, productId: true, kind: true, status: true } });
    if (!e) return null;
    // a chave nasce no aparelho: de outra conta, loja ou curso não é o mesmo envio
    const same = e.storeId === input.storeId && e.kind === kind && (e.productId === null || e.productId === input.productId) && (e.userId === null || e.userId === userId);
    if (!same) throw new EnrollError("Pedido inválido. Atualize a página e tente de novo.");
    // enviou sem conta, entrou e enviou de novo: passa a ser da conta
    if (userId && e.userId === null) {
      const r = await db.enrollment.updateMany({ where: { id: e.id, userId: null }, data: { userId } });
      if (!r.count) return before();
    }
    return { id: e.id, token, created: false, linked: e.userId !== null || userId !== null, status: e.status as EnrollStatus };
  };
  // reenvio por internet ruim: devolve o mesmo, sem gastar o limite
  const same = await before();
  if (same) return same;

  await limit(`enroll:${who}`, who === "ip:local" ? PER_PERSON_SHARED : PER_PERSON, 3600);
  if (userId && ip) await limit(`enroll:net:${ip}`, ip === "local" ? PER_PERSON_SHARED : PER_IP, 3600);
  const visible = await visibleStoreWhere();
  if ((await productsOutsidePlan([input.storeId])).has(input.productId)) throw new EnrollError("Este curso não está mais disponível. Atualize a página.");
  // antes dos limites que valem para todos: envio inválido não fecha a escola para os outros
  await findOffer(db, visible, input, kind);
  await limit(`enroll:phone:${input.storeId}:${input.phone}`, PER_PHONE_DAY, DAY);
  await limit(`enroll:store:${input.storeId}`, PER_STORE_DAY, DAY);

  const saved = await inStore(input.storeId, async (tx) => {
    // reenvio que esperou a trava enquanto o primeiro gravava
    if (await tx.enrollment.findUnique({ where: { idemKey: input.idemKey }, select: { id: true } })) return null;
    const offer = await findOffer(tx, visible, input, kind);
    const { product, course, klass } = offer;
    if (await already(tx, input, userId, kind))
      throw new EnrollError(
        kind === "ENROLL" ? `${input.studentName} já tem um pedido de matrícula neste curso. Veja em Pedidos.` : `${input.studentName} já pediu as aulas experimentais deste curso. Veja em Pedidos.`,
      );
    const decided = await decide(tx, offer);
    return tx.enrollment.create({
      data: {
        storeId: input.storeId,
        productId: product.id,
        classId: klass?.id ?? null,
        userId,
        kind,
        tokenHash: hashOrderToken(token),
        idemKey: input.idemKey,
        // o combinado fica como estava no envio: mudar o preço ou a turma depois não muda este pedido
        courseName: product.name,
        classText: klass ? `${klass.name} · ${classWhen(klass)}` : "",
        studentName: input.studentName,
        guardianName: input.guardianName,
        customerPhone: input.phone,
        note: input.note,
        monthly: product.price || null,
        enrollFee: course.enrollFee,
        material: course.material,
        lessonsMonth: course.lessonsMonth,
        lessonMin: course.format === "FLEX" ? course.lessonMin : null,
        ...decided,
      },
      select: { id: true, status: true },
    });
  }).catch((e: unknown) => {
    // a mesma chave em outra loja ao mesmo tempo: before() diz que não vale
    if ((e as { code?: unknown })?.code === "P2002") return null;
    throw e;
  });
  if (!saved) return (await before())!;
  return { id: saved.id, token, created: true, linked: userId !== null, status: saved.status as EnrollStatus };
}

/**
 * Pede a matrícula. Sempre espera a escola confirmar. Turma cheia vira lista de espera só se a pessoa pediu.
 * `who`: conta ("u:<id>") ou aparelho ("ip:<ip>") para o limite de envios; `ip`: vai junto quando há login.
 */
export const requestEnrollment = (input: EnrollInput, userId: string | null, who = userId ? `u:${userId}` : "ip:local", ip?: string) =>
  place("ENROLL", input, userId, who, ip, async (_tx, { product, course, klass, seatsLeft }) => {
    if (input.seen !== undefined && input.seen !== offerSeen(product.price, course, klass)) throw new OfferChangedError();
    if (seatsLeft > 0) return { status: "NEW" };
    if (!input.waitlist) throw new ClassFullError();
    return { status: "WAITLIST" };
  });

/** Aulas experimentais: na turma, individuais, ou só quando o aluno pode, para a escola marcar. Um pacote por pessoa por curso */
export const requestTrial = (input: TrialRequest, userId: string | null, who = userId ? `u:${userId}` : "ip:local", ip?: string) =>
  place("TRIAL", input, userId, who, ip, (tx, offer) => placeTrial(tx, offer, input, userId));

/* ------------------------------ aluno ------------------------------ */

const lessonSelect = { slot: true, minutes: true, professionalName: true, status: true } satisfies Prisma.CourseLessonSelect;
const lessonsInOrder = { orderBy: [{ slot: "asc" }, { id: "asc" }], select: lessonSelect } satisfies Prisma.Enrollment$lessonsArgs;
type Shown = Prisma.CourseLessonGetPayload<{ select: typeof lessonSelect }>;
/** A aula que representa as experimentais numa linha só: a próxima; sem nenhuma por vir, a última. `lessons` em ordem de data */
export function shownLesson(lessons: readonly Shown[], now: Date, tz: StoreZone): Shown | null {
  const live = lessons.filter((l) => l.status !== "CANCELLED");
  return live.find((l) => l.status === "BOOKED" && !slotPassed(parseSlot(l.slot)!, now, tz)) ?? live.at(-1) ?? lessons.at(-1) ?? null;
}

/** Matrícula para quem pediu (conta ou link com segredo). Não depende da loja estar no ar. Nunca devolve o segredo. */
export async function getTrackedEnrollment(id: string, token: string | null | undefined, viewerId: string | null, now = new Date()) {
  if (!validId(id)) return null;
  const e = await db.enrollment.findUnique({
    where: { id },
    select: {
      id: true,
      userId: true,
      tokenHash: true,
      kind: true,
      status: true,
      cancelledBy: true,
      productId: true,
      classId: true,
      courseName: true,
      classText: true,
      studentName: true,
      guardianName: true,
      note: true,
      monthly: true,
      enrollFee: true,
      material: true,
      lessonsMonth: true,
      lessonMin: true,
      askedAt: true,
      reply: true,
      holdUntil: true,
      holdMissedAt: true,
      answeredAt: true,
      createdAt: true,
      updatedAt: true,
      lessons: lessonsInOrder,
      store: { select: { slug: true, name: true, logoUrl: true, brandColor: true, state: true, whatsapp: true, phone: true, deletedAt: true } },
    },
  });
  if (!e || !isCustomer(e, token, viewerId)) return null;
  const { tokenHash: _t, askedAt: _a, holdMissedAt: missed, userId, store, lessons, kind, status, cancelledBy, ...rest } = e;
  void [_t, _a];
  const tz = storeZone(store.state);
  const shown = kind === "TRIAL" ? shownLesson(lessons, now, tz) : null;
  // quantas pessoas estão na frente, contando esta: "Você é o 2º da fila". Quem deixou a vez passar fica depois dos outros
  const earlier: Prisma.EnrollmentWhereInput = { OR: [{ createdAt: { lt: e.createdAt } }, { createdAt: e.createdAt, id: { lt: e.id } }] };
  const ahead: Prisma.EnrollmentWhereInput = missed ? { OR: [{ holdMissedAt: null }, earlier] } : { holdMissedAt: null, ...earlier };
  const waitPos = status === "WAITLIST" && e.classId ? 1 + (await db.enrollment.count({ where: { classId: e.classId, kind: "ENROLL", status: "WAITLIST", ...ahead } })) : null;
  return {
    ...rest,
    kind: kind as EnrollKind,
    status: status as EnrollStatus,
    cancelledBy: cancelledBy as "STORE" | "CUSTOMER" | null,
    hasAccount: userId !== null,
    canCancel: canCustomerCancel(e, now, tz),
    waitPos,
    /** experimental: a próxima aula (ou a última) */
    slot: shown?.slot ?? null,
    slotMinutes: shown?.minutes ?? null,
    professionalName: shown?.professionalName ?? null,
    /** as aulas de uma experimental ou de um pacote confirmado (null = matrícula em turma) */
    schedule: await scheduleOf(id, now),
    store: { slug: store.slug, name: store.name, logoUrl: store.logoUrl, brandColor: store.brandColor, state: store.state, whatsapp: store.whatsapp, phone: store.phone },
    storeGone: store.deletedAt !== null,
  };
}
export type TrackedEnrollment = NonNullable<Awaited<ReturnType<typeof getTrackedEnrollment>>>;

/** O que muda na tela do aluno enquanto ela está aberta (datas em ISO) */
export type EnrollmentSnapshot = Pick<TrackedEnrollment, "kind" | "status" | "cancelledBy" | "reply" | "slot" | "slotMinutes" | "professionalName" | "canCancel" | "waitPos" | "schedule"> & { /** vaga guardada até (ISO); null = não é a vez dele */ holdUntil: string | null; answeredAt: string | null; updatedAt: string };
export const enrollmentSnapshot = (e: TrackedEnrollment): EnrollmentSnapshot => ({
  kind: e.kind,
  status: e.status,
  cancelledBy: e.cancelledBy,
  reply: e.reply,
  slot: e.slot,
  slotMinutes: e.slotMinutes,
  professionalName: e.professionalName,
  canCancel: e.canCancel,
  waitPos: e.waitPos,
  schedule: e.schedule,
  holdUntil: e.holdUntil?.toISOString() ?? null,
  answeredAt: e.answeredAt?.toISOString() ?? null,
  updatedAt: e.updatedAt.toISOString(),
});

/** Matrículas e experimentais da conta, da mais nova para a mais antiga */
export async function listMyEnrollments(userId: string, now = new Date()) {
  const rows = await db.enrollment.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 30,
    select: {
      id: true,
      kind: true,
      status: true,
      cancelledBy: true,
      courseName: true,
      classText: true,
      studentName: true,
      createdAt: true,
      holdUntil: true,
      askedAt: true,
      offers: true,
      lessonsTotal: true,
      missCounts: true,
      lessons: lessonsInOrder,
      store: { select: { name: true, slug: true, logoUrl: true, brandColor: true, state: true } },
    },
  });
  return rows.map(({ lessons, askedAt, offers, lessonsTotal, missCounts, ...e }) => {
    const tz = storeZone(e.store.state);
    const ahead = (slot: string) => !slotPassed(parseSlot(slot)!, now, tz);
    const next = lessons.find((l) => l.status === "BOOKED" && ahead(l.slot));
    return {
      ...e,
      slot: (e.kind === "TRIAL" ? shownLesson(lessons, now, tz) : next)?.slot ?? null,
      /** disse quando pode e espera a escola */
      asked: askedAt !== null,
      /** a escola mandou horários e ainda dá para escolher */
      offers: parseOffers(offers).some((o) => offerLive(o.slot, now, tz)),
      trial: e.kind === "TRIAL" ? trialUse(lessons, lessonsTotal ?? 1, missCounts) : null,
    };
  });
}

async function customerEnrollment(id: string, token: string | null, viewerId: string | null) {
  const e = validId(id)
    ? await db.enrollment.findUnique({
        where: { id },
        select: { id: true, storeId: true, userId: true, tokenHash: true, kind: true, status: true, store: { select: agendaSelect } },
      })
    : null;
  if (!e || !isCustomer(e, token, viewerId)) throw new EnrollError(NOT_FOUND);
  return e;
}

/** As aulas por dar saem da agenda. Pedido que a escola nunca confirmou não teve aula: saem todas */
const dropLessons = (tx: Tx, e: { id: string; status: string }, now: Date, tz: StoreZone) =>
  tx.courseLesson.updateMany({ where: { enrollmentId: e.id, status: "BOOKED", ...(e.status === "NEW" ? {} : { slot: { gt: slotNow(now, tz) } }) }, data: { status: "CANCELLED" } });

const seatSelect = { id: true, kind: true, status: true, classId: true, holdUntil: true } satisfies Prisma.EnrollmentSelect;
/** A turma que ganhou vaga quando esta matrícula saiu, para chamar a próxima pessoa (seatFreed) */
const freedBy = (e: Prisma.EnrollmentGetPayload<{ select: typeof seatSelect }>, now: Date): string | undefined =>
  (e.kind === "ENROLL" && (e.status === "NEW" || e.status === "CONFIRMED" || (e.status === "WAITLIST" && e.holdUntil && e.holdUntil > now)) && e.classId) || undefined;

/** O aluno desiste (link ou conta). Matrícula confirmada, só falando com a escola. `freed`: turma que ganhou vaga */
export async function cancelEnrollment(id: string, token: string | null, viewerId: string | null): Promise<{ changed: boolean; freed?: string }> {
  const seen = await customerEnrollment(id, token, viewerId);
  const tz = storeZone(seen.store.state);
  return inStore(seen.storeId, async (tx) => {
    // dentro da trava: a escola pode ter respondido, ou marcado as aulas, neste instante
    const now = new Date();
    const e = await tx.enrollment.findUniqueOrThrow({ where: { id: seen.id }, select: { ...seatSelect, askedAt: true, lessons: { select: { slot: true, status: true } } } });
    if (e.status === "CANCELLED") return { changed: false };
    if (!canCustomerCancel(e, now, tz)) {
      if (e.status !== seen.status) throw new EnrollError("A escola acabou de responder. Atualize a página.");
      throw new EnrollError(e.kind === "TRIAL" ? "As aulas já passaram ou o pedido foi encerrado." : e.status === "CONFIRMED" ? "Sua matrícula já foi confirmada. Para sair do curso, fale com a escola." : "Este pedido já foi encerrado.");
    }
    await tx.enrollment.update({ where: { id: e.id }, data: { status: "CANCELLED", cancelledBy: "CUSTOMER", ...FORGET_SCHEDULE } });
    await dropLessons(tx, e, now, tz);
    return { changed: true, freed: freedBy(e, now) };
  });
}

/** O aluno desmarca até o prazo da agenda; a aula volta para o pacote */
export async function cancelLesson(id: string, token: string | null, viewerId: string | null, lessonId: string): Promise<{ changed: boolean }> {
  const e = await customerEnrollment(id, token, viewerId);
  const l = validId(lessonId) ? await db.courseLesson.findFirst({ where: { id: lessonId, enrollmentId: e.id }, select: { id: true, slot: true, status: true } }) : null;
  if (!l) throw new EnrollError("Aula não encontrada.");
  if (l.status === "CANCELLED") return { changed: false };
  const { changeHours } = bookingOf(e.store);
  if (!changeHours) throw new EnrollError("Para desmarcar, fale com a escola.");
  if (!lessonCancelable(l, changeHours, new Date(), storeZone(e.store.state))) throw new EnrollError(`O prazo para desmarcar é até ${changeHours} horas antes. Fale com a escola.`);
  const r = await db.courseLesson.updateMany({ where: { id: l.id, status: "BOOKED" }, data: { status: "CANCELLED" } });
  return { changed: r.count > 0 };
}

/* ------------------------------ avisos no aparelho ------------------------------ */

/** hasAccount: é de uma conta (o aviso sai do aparelho quando ela sair; ver push-device.ts) */
export async function watchEnrollment(id: string, token: string | null, viewerId: string | null, sub: { endpoint: string; p256dh: string; auth: string }): Promise<{ hasAccount: boolean }> {
  const e = await customerEnrollment(id, token, viewerId);
  if (!isLiveEnrollment(e.status)) throw new EnrollError("Este pedido já foi encerrado.");
  await db.enrollmentWatch.upsert({
    where: { enrollmentId_endpoint: { enrollmentId: e.id, endpoint: sub.endpoint } },
    update: { p256dh: sub.p256dh, auth: sub.auth },
    create: { enrollmentId: e.id, ...sub },
  });
  const extra = await db.enrollmentWatch.findMany({ where: { enrollmentId: e.id }, orderBy: { createdAt: "desc" }, skip: 5, select: { id: true } });
  if (extra.length) await db.enrollmentWatch.deleteMany({ where: { id: { in: extra.map((x) => x.id) } } });
  return { hasAccount: e.userId !== null };
}
export const isWatchingEnrollment = (enrollmentId: string, endpoint: string) => db.enrollmentWatch.count({ where: { enrollmentId, endpoint } }).then((n) => n > 0);
export const unwatchEnrollment = (enrollmentId: string, endpoint: string) => db.enrollmentWatch.deleteMany({ where: { enrollmentId, endpoint } });

/* ------------------------------ escola ------------------------------ */

const boardSelect = {
  id: true,
  kind: true,
  status: true,
  cancelledBy: true,
  productId: true,
  classId: true,
  courseName: true,
  classText: true,
  studentName: true,
  guardianName: true,
  customerPhone: true,
  note: true,
  monthly: true,
  enrollFee: true,
  material: true,
  lessonsMonth: true,
  lessonMin: true,
  lessonsTotal: true,
  trialDays: true,
  missCounts: true,
  professionalName: true,
  availability: true,
  perWeek: true,
  availabilityNote: true,
  askedAt: true,
  offersAt: true,
  holdUntil: true,
  holdMissedAt: true,
  reply: true,
  answeredAt: true,
  createdAt: true,
  updatedAt: true,
  lessons: { orderBy: [{ slot: "asc" }, { id: "asc" }], select: { slot: true, status: true } },
} satisfies Prisma.EnrollmentSelect;
type BoardRow = Prisma.EnrollmentGetPayload<{ select: typeof boardSelect }>;

/** Matrícula na lista do painel (datas em ISO) */
export type BoardEnrollment = Omit<BoardRow, "lessons" | "lessonsTotal" | "trialDays" | "missCounts" | "kind" | "status" | "cancelledBy" | "availability" | "askedAt" | "offersAt" | "holdUntil" | "holdMissedAt" | "answeredAt" | "createdAt" | "updatedAt"> & {
  kind: EnrollKind;
  status: EnrollStatus;
  cancelledBy: "STORE" | "CUSTOMER" | null;
  /** professor que ele prefere (professionalName) e quando pode */
  availability: Availability[];
  /** disse quando pode e espera a escola */
  askedAt: string | null;
  /** a escola mandou opções e ele ainda não escolheu */
  offersAt: string | null;
  /** vaga guardada para ele até */
  holdUntil: string | null;
  /** a vaga foi guardada para ele e o prazo passou */
  holdMissedAt?: string | null;
  /** as aulas em uma linha (null = matrícula em turma, ou pacote ainda não confirmado) */
  lessons: BoardLessons | null;
  answeredAt: string | null;
  createdAt: string;
  updatedAt: string;
};
const boardRow = ({ lessonsTotal, trialDays, missCounts, lessons, ...e }: BoardRow, agenda: ReturnType<typeof agendaOf>, now: Date): BoardEnrollment => ({
  ...e,
  kind: e.kind as EnrollKind,
  status: e.status as EnrollStatus,
  cancelledBy: e.cancelledBy as BoardEnrollment["cancelledBy"],
  availability: parseAvailability(e.availability),
  askedAt: e.askedAt?.toISOString() ?? null,
  offersAt: e.offersAt?.toISOString() ?? null,
  holdUntil: e.holdUntil?.toISOString() ?? null,
  holdMissedAt: e.holdMissedAt?.toISOString() ?? null,
  lessons: boardLessons({ ...e, lessonsTotal, trialDays, missCounts, lessons }, agenda, now),
  answeredAt: e.answeredAt?.toISOString() ?? null,
  createdAt: e.createdAt.toISOString(),
  updatedAt: e.updatedAt.toISOString(),
});

export type EnrollFilter = { kind?: EnrollKind; productId?: string; classId?: string };

/** Pedidos da escola: os que esperam resposta (o mais antigo na frente), a fila de espera na ordem, os confirmados e os encerrados */
export async function listEnrollments(storeId: string, filter: EnrollFilter = {}, now = new Date()): Promise<BoardEnrollment[]> {
  const store = await db.store.findUnique({ where: { id: storeId }, select: agendaSelect });
  if (!store) return [];
  const agenda = agendaOf(store);
  const where = { storeId, ...(filter.kind ? { kind: filter.kind } : {}), ...(filter.productId ? { productId: filter.productId } : {}), ...(filter.classId ? { classId: filter.classId } : {}) };
  const first = { createdAt: "asc" } as const;
  const latest = { updatedAt: "desc" } as const;
  // cada grupo com o seu limite: muitos encerrados não empurram para fora um que ainda está em andamento
  const rows = await Promise.all([
    db.enrollment.findMany({ where: { ...where, status: "NEW" }, orderBy: first, take: 200, select: boardSelect }),
    db.enrollment.findMany({ where: { ...where, status: "WAITLIST" }, orderBy: first, take: 200, select: boardSelect }),
    db.enrollment.findMany({ where: { ...where, status: "CONFIRMED" }, orderBy: latest, take: 500, select: boardSelect }),
    db.enrollment.findMany({ where: { ...where, status: { in: ["DECLINED", "CANCELLED", "DONE"] } }, orderBy: latest, take: 60, select: boardSelect }),
  ]);
  return rows.flat().map((e) => boardRow(e, agenda, now));
}

/** O que espera a escola: pedido novo, e aluno confirmado que disse quando pode (a aba "Novas" do painel) */
export const countNewEnrollments = (storeId: string) => db.enrollment.count({ where: { storeId, OR: [{ status: "NEW" }, { status: "CONFIRMED", askedAt: { not: null } }] } });

export type EnrollmentDesk = {
  /** esperando a resposta da escola */
  newEnrollments: number;
  newestEnrollment: { id: string; createdAt: string } | null;
  /** muda com qualquer pedido novo, respondido ou apagado, e com qualquer aula */
  enrollmentsVersion: string;
};
export async function getEnrollmentsVersion(storeId: string): Promise<string> {
  const what = { where: { storeId }, _max: { updatedAt: true }, _count: { _all: true } } as const;
  const both = await Promise.all([db.enrollment.aggregate(what), db.courseLesson.aggregate(what)]);
  return both.map((a) => `${a._max.updatedAt?.getTime() ?? 0}-${a._count._all}`).join("-");
}
export async function getEnrollmentDesk(storeId: string, version?: string): Promise<EnrollmentDesk> {
  // a versão vem antes: o que chegar entre as consultas muda a próxima, em vez de passar batido
  const enrollmentsVersion = version ?? (await getEnrollmentsVersion(storeId));
  const [newEnrollments, newest] = await Promise.all([
    countNewEnrollments(storeId),
    db.enrollment.findFirst({ where: { storeId, status: "NEW" }, orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true } }),
  ]);
  return { newEnrollments, newestEnrollment: newest && { id: newest.id, createdAt: newest.createdAt.toISOString() }, enrollmentsVersion };
}

export type EnrollAction = "confirm" | "decline" | "call" | "done" | "cancel";
/** De quais situações cada resposta sai, e para onde vai */
const MOVES: Record<EnrollAction, { from: EnrollStatus[]; to: EnrollStatus }> = {
  confirm: { from: ["NEW"], to: "CONFIRMED" },
  decline: { from: ["NEW", "WAITLIST"], to: "DECLINED" },
  // abriu vaga: sai da espera e passa a ocupar a vaga, esperando a confirmação da escola
  call: { from: ["WAITLIST"], to: "NEW" },
  done: { from: ["CONFIRMED"], to: "DONE" },
  cancel: { from: ["CONFIRMED"], to: "CANCELLED" },
};
const MOVED = "Este pedido mudou enquanto você olhava. Atualize a página.";

/**
 * A escola responde. Só sai da situação certa, e só na matrícula dela; repetir o mesmo toque não faz nada (changed:
 * false). `freed`: turma que ganhou vaga. `lessonIds`: aulas que o aluno tinha escolhido e ficaram confirmadas.
 */
export async function answerEnrollment(storeId: string, id: string, { action, reply = "" }: { action: EnrollAction; reply?: string }): Promise<{ changed: boolean; status: EnrollStatus; freed?: string; lessonIds?: string[] }> {
  const { from, to } = MOVES[action];
  const seen = validId(id) ? await db.enrollment.findFirst({ where: { id, storeId }, select: { status: true, store: { select: { state: true } } } }) : null;
  if (!seen) throw new EnrollError("Matrícula não encontrada. Atualize a página.");
  if (seen.status === to) return { changed: false, status: to };
  if (!(from as string[]).includes(seen.status)) throw new EnrollError(MOVED);
  await limitAnswers(storeId, id, ANSWERS_EACH);
  return inStore(storeId, async (tx) => {
    const now = new Date();
    const e = await tx.enrollment.findFirst({ where: { id, storeId }, select: { ...seatSelect, class: { select: { id: true, seats: true } }, lessons: { where: { status: "BOOKED" }, select: { id: true } } } });
    // a mesma resposta em duas telas: a segunda encontra feito
    if (e?.status === to) return { changed: false, status: to };
    if (!e || !(from as string[]).includes(e.status)) throw new EnrollError(MOVED);
    // chamar da espera passa por cima da fila, mas não das vagas; a guardada para ele mesmo é dele
    if (action === "call" && e.class && e.class.seats <= ((await seatsUsed(tx, [e.class.id], { except: e.id, now })).get(e.class.id) ?? 0)) throw new EnrollError("A turma ainda está cheia. Libere uma vaga ou aumente o número de vagas.");
    const over = action === "decline" || action === "cancel" || action === "done";
    await tx.enrollment.update({
      where: { id },
      data: {
        status: to,
        reply: reply.trim().slice(0, ENROLL_REPLY_MAX),
        answeredAt: now,
        ...(to === "CANCELLED" ? { cancelledBy: "STORE" } : {}),
        ...(action === "call" ? { holdUntil: null, holdMissedAt: null, storeRemindedAt: null } : {}),
        ...(over ? FORGET_SCHEDULE : {}),
      },
    });
    if (over) await dropLessons(tx, e, now, storeZone(seen.store.state));
    return { changed: true, status: to, freed: over ? freedBy(e, now) : undefined, lessonIds: action === "confirm" && e.lessons.length ? e.lessons.map((l) => l.id) : undefined };
  });
}

/** Apaga de vez um pedido encerrado (teste, engano). Aberto, a escola responde antes: o aluno fica sabendo */
export async function deleteEnrollmentByStore(storeId: string, id: string) {
  const r = await db.enrollment.deleteMany({ where: { id, storeId, status: { notIn: LIVE_ENROLL_STATUS } } });
  if (!r.count) throw new EnrollError("Encerre este pedido antes de apagar.");
}

export type LessonView = { id: string; slot: string; minutes: number; professionalName: string | null; status: LessonStatus };
export type StoreLesson = LessonView & { enrollmentId: string; /** experimental ou pacote */ kind: EnrollKind; /** experimental dentro da turma */ inClass: boolean; courseName: string; studentName: string; customerPhone: string };
/** Aulas individuais e experimentais para o painel: as próximas e as que passaram nos últimos 31 dias (para marcar dada ou falta) */
export async function listStoreLessons(storeId: string, tz: StoreZone, now = new Date()): Promise<StoreLesson[]> {
  const rows = await db.courseLesson.findMany({
    where: { storeId, status: { not: "CANCELLED" }, slot: { gte: slotDay(now, -31, tz) } },
    orderBy: { slot: "asc" },
    take: 1000,
    select: { id: true, slot: true, minutes: true, professionalName: true, status: true, classId: true, enrollmentId: true, enrollment: { select: { kind: true, courseName: true, studentName: true, customerPhone: true } } },
  });
  return rows.map(({ enrollment, status, classId, ...l }) => ({ ...l, ...enrollment, kind: enrollment.kind as EnrollKind, inClass: classId !== null, status: status as LessonStatus }));
}

/** Aula dada ou falta (depois que ela começa), ou desmarcada pela escola, que devolve a aula ao aluno */
export async function markLesson(storeId: string, lessonId: string, status: Exclude<LessonStatus, "BOOKED">, now = new Date()): Promise<{ changed: boolean; enrollmentId: string }> {
  const l = validId(lessonId) ? await db.courseLesson.findFirst({ where: { id: lessonId, storeId }, select: { id: true, slot: true, status: true, enrollmentId: true, store: { select: { state: true } } } }) : null;
  if (!l) throw new EnrollError("Aula não encontrada. Atualize a página.");
  if (l.status === status) return { changed: false, enrollmentId: l.enrollmentId };
  if (l.status === "CANCELLED") throw new EnrollError("Esta aula foi desmarcada.");
  if (status !== "CANCELLED" && !slotPassed(parseSlot(l.slot)!, now, storeZone(l.store.state))) throw new EnrollError("Esta aula ainda não começou.");
  const r = await db.courseLesson.updateMany({ where: { id: l.id, storeId, status: l.status, slot: l.slot }, data: { status } });
  if (!r.count) throw new EnrollError("Esta aula mudou enquanto você olhava. Atualize a página.");
  return { changed: true, enrollmentId: l.enrollmentId };
}

/** Loja que saiu: encerra o que está em andamento e devolve os ids, para avisar os alunos */
export async function closeOpenEnrollments(storeId: string, reason: string): Promise<string[]> {
  const open = await db.enrollment.findMany({ where: { storeId, status: { in: LIVE_ENROLL_STATUS } }, select: { id: true, status: true } });
  const closed: string[] = [];
  for (const { id, status } of open) {
    const r = await db.enrollment.updateMany({ where: { id, status }, data: { status: "CANCELLED", cancelledBy: "STORE", reply: reason, answeredAt: new Date(), ...FORGET_SCHEDULE } });
    if (r.count) closed.push(id);
  }
  await db.courseLesson.updateMany({ where: { storeId, status: "BOOKED" }, data: { status: "CANCELLED" } });
  return closed;
}

/* ------------------------------ prazo de guarda ------------------------------ */

export const ENROLL_KEEP_DAYS = 365;
/** experimentais que terminaram e ninguém encerrou: a escola ainda convida para a matrícula nesse tempo (trial-ended.ts) */
const TRIAL_OVER_DAYS = 30;

/**
 * Faxina diária: recusados, cancelados e experimentais encerradas saem depois de 12 meses. Experimental que ficou
 * aberta também conta, pela data da última aula: ninguém volta nela.
 */
export async function purgeEnrollments(now = new Date()): Promise<number> {
  const old = new Date(now.getTime() - ENROLL_KEEP_DAYS * DAY * 1000);
  const quiet = slotDay(now, -TRIAL_OVER_DAYS);
  // nenhuma aula há 30 dias; sem aula para marcar (acabaram, ou o prazo passou), a experimental terminou
  const idle = await db.enrollment.findMany({
    where: { kind: "TRIAL", status: "CONFIRMED", askedAt: null, lessons: { some: { status: { not: "CANCELLED" } }, none: { slot: { gte: quiet } } } },
    take: 2000,
    select: { id: true, kind: true, status: true, lessonsMonth: true, lessonsTotal: true, trialDays: true, missCounts: true, lessons: { select: { slot: true, status: true } } },
  });
  const over = idle.filter((e) => !lessonUse(e, DEFAULT_RULES, quiet)!.toBook).map((e) => e.id);
  if (over.length) await db.enrollment.updateMany({ where: { id: { in: over }, status: "CONFIRMED", askedAt: null }, data: { status: "DONE", ...FORGET_SCHEDULE } });
  const r = await db.enrollment.deleteMany({
    where: {
      OR: [
        { status: { in: ["DECLINED", "CANCELLED"] }, updatedAt: { lt: old } },
        { kind: "TRIAL", status: "DONE", updatedAt: { lt: old } },
        { kind: "TRIAL", createdAt: { lt: old }, AND: [{ OR: [{ askedAt: null }, { askedAt: { lt: old } }] }], lessons: { none: { slot: { gte: slotDay(now, -ENROLL_KEEP_DAYS) } } } },
      ],
    },
  });
  return r.count;
}
