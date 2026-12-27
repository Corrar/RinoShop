import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { recalcStoreRating } from "@/lib/ratings";
import { createReport, hideReview, listReports, reportSchema, resolveReports, restoreReview } from "@/lib/reports";
import type { ReportTarget } from "@/lib/report-reasons";
import { resolutionLabel } from "@/components/admin/texts";
import { getRatingDistribution } from "@/lib/queries/store-page";

// dados próprios (prefixo único): o banco local é compartilhado com outros testes
const TAG = `vitest-moderation-${randomUUID().slice(0, 8)}`;
let storeId = "";
let ownerId = "";
const users: string[] = [];
const reviews: string[] = [];

beforeAll(async () => {
  const forno = await db.store.findUniqueOrThrow({ where: { slug: "pizzaria-forno-a-lenha" }, select: { categoryId: true } });
  const owner = await db.user.create({ data: { name: "Dono Teste", email: `${TAG}-dono@example.com`, passwordHash: "x", role: "MERCHANT" } });
  ownerId = owner.id;
  const store = await db.store.create({ data: { slug: TAG, name: "Loja Moderação Teste", ownerId, categoryId: forno.categoryId } });
  storeId = store.id;
  for (const [n, rating] of [
    [1, 5],
    [2, 1],
  ] as const) {
    const u = await db.user.create({ data: { name: `Cliente ${n}`, email: `${TAG}-${n}@example.com`, passwordHash: "x" } });
    users.push(u.id);
    const r = await db.review.create({ data: { storeId, userId: u.id, rating, comment: n === 2 ? "texto ofensivo" : "" } });
    reviews.push(r.id);
  }
  await recalcStoreRating(db, storeId);
});

afterAll(async () => {
  await db.store.deleteMany({ where: { slug: TAG } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

const input = (target: ReportTarget, id: string, reason = "OFFENSIVE", details = "") =>
  reportSchema.parse({ target, id, reason, details });

describe("denúncias", () => {
  it("'Outro motivo' pede uma explicação; motivo fora da lista é recusado", () => {
    expect(reportSchema.safeParse({ target: "REVIEW", id: "x", reason: "OTHER" }).success).toBe(false);
    expect(reportSchema.safeParse({ target: "REVIEW", id: "x", reason: "OTHER", details: "propaganda de outra loja" }).success).toBe(true);
    expect(reportSchema.safeParse({ target: "REVIEW", id: "x", reason: "QUALQUER" }).success).toBe(false);
  });

  it("visitante denuncia uma avaliação uma vez só (repetir não cria outra linha)", async () => {
    const a = await createReport(input("REVIEW", reviews[1]), { visitor: `${TAG}-ip1` });
    expect(a).toMatchObject({ ok: true, created: true, first: true });
    const again = await createReport(input("REVIEW", reviews[1]), { visitor: `${TAG}-ip1` });
    expect(again).toMatchObject({ ok: true, created: false });
    // outra pessoa: entra, mas não é a primeira (os admins já foram avisados)
    const other = await createReport(input("REVIEW", reviews[1], "PERSONAL_DATA"), { userId: users[0] });
    expect(other).toMatchObject({ ok: true, created: true, first: false });
    expect(await db.report.count({ where: { reviewId: reviews[1], status: "OPEN" } })).toBe(2);
  });

  it("lojista denuncia avaliação da própria loja; ninguém denuncia a própria avaliação ou loja", async () => {
    expect(await createReport(input("REVIEW", reviews[0], "FAKE"), { userId: ownerId })).toMatchObject({ ok: true, created: true });
    expect(await createReport(input("REVIEW", reviews[0]), { userId: users[0] })).toMatchObject({ ok: false });
    expect(await createReport(input("STORE", storeId, "SCAM"), { userId: ownerId })).toMatchObject({ ok: false });
    expect(await createReport(input("STORE", storeId, "SCAM"), { userId: users[1] })).toMatchObject({ ok: true, created: true });
    // sem conta e sem IP não grava
    expect(await createReport(input("STORE", storeId), {})).toMatchObject({ ok: false });
  });

  it("avaliação oculta sai da nota, da distribuição e fecha as denúncias dela", async () => {
    let s = await db.store.findUniqueOrThrow({ where: { id: storeId }, select: { ratingAvg: true, ratingCount: true } });
    expect(s).toEqual({ ratingAvg: 3, ratingCount: 2 });

    await hideReview(reviews[1]);
    s = await db.store.findUniqueOrThrow({ where: { id: storeId }, select: { ratingAvg: true, ratingCount: true } });
    expect(s).toEqual({ ratingAvg: 5, ratingCount: 1 });
    expect((await getRatingDistribution(storeId))[1]).toBe(0);
    expect(await db.report.count({ where: { reviewId: reviews[1], status: "OPEN" } })).toBe(0);
    expect(await db.report.count({ where: { reviewId: reviews[1], resolution: "HIDE_REVIEW" } })).toBe(2);
    const label = async () => resolutionLabel((await listReports()).resolved.find((r) => r.review?.id === reviews[1])!);
    expect(await label()).toBe("Avaliação oculta");
    // oculta não pode mais ser denunciada (já saiu do ar)
    expect(await createReport(input("REVIEW", reviews[1]), { visitor: `${TAG}-ip2` })).toMatchObject({ ok: false });

    // recalcular de novo (outra avaliação, conta apagada) não traz a oculta de volta
    await recalcStoreRating(db, storeId);
    s = await db.store.findUniqueOrThrow({ where: { id: storeId }, select: { ratingAvg: true, ratingCount: true } });
    expect(s.ratingCount).toBe(1);

    await restoreReview(reviews[1]);
    s = await db.store.findUniqueOrThrow({ where: { id: storeId }, select: { ratingAvg: true, ratingCount: true } });
    expect(s).toEqual({ ratingAvg: 3, ratingCount: 2 });
    // a denúncia resolvida acompanha: a avaliação está de volta na loja
    expect(await label()).toBe("Ocultada e devolvida");
  });

  it("resolver sem ação fecha todas as denúncias abertas da loja", async () => {
    await createReport(input("STORE", storeId, "SPAM"), { visitor: `${TAG}-ip3` });
    const one = await db.report.findFirstOrThrow({ where: { target: "STORE", storeId, status: "OPEN" } });
    expect(await resolveReports(one.id, "NONE")).toBe(2);
    expect(await db.report.count({ where: { target: "STORE", storeId, status: "OPEN" } })).toBe(0);
  });

  it("denúncia de item: a loja sai do item, uma por pessoa, e o dono não denuncia o próprio", async () => {
    const item = await db.product.create({ data: { storeId, name: "Bolo de teste", price: 1000 } });
    const other = await db.product.create({ data: { storeId, name: "Outro item", price: 1000 } });
    const first = await createReport(input("PRODUCT", item.id, "ILLEGAL"), { visitor: `${TAG}-ip4` });
    expect(first).toMatchObject({ ok: true, created: true, first: true, storeName: "Loja Moderação Teste" });
    expect(await createReport(input("PRODUCT", item.id, "FAKE"), { visitor: `${TAG}-ip4` })).toMatchObject({ created: false });
    expect(await createReport(input("PRODUCT", item.id, "FAKE"), { userId: users[0] })).toMatchObject({ created: true, first: false });
    // outro item da mesma loja é outro assunto
    expect(await createReport(input("PRODUCT", other.id), { visitor: `${TAG}-ip4` })).toMatchObject({ created: true, first: true });
    expect(await createReport(input("PRODUCT", item.id), { userId: ownerId })).toMatchObject({ ok: false });
    expect(await createReport(input("PRODUCT", "nao-existe"), { visitor: `${TAG}-ip4` })).toMatchObject({ ok: false, message: "Item não encontrado." });

    const row = (await listReports()).open.find((r) => r.product?.id === item.id)!;
    expect(row).toMatchObject({ target: "PRODUCT", store: { id: storeId }, product: { name: "Bolo de teste" } });
    expect(await resolveReports(row.id, "NONE")).toBe(2);
    expect(await db.report.count({ where: { productId: other.id, status: "OPEN" } })).toBe(1);
  });

  it("item apagado depois: a denúncia fica na fila e fechar uma não leva a de outro item", async () => {
    const [a, b] = await Promise.all(["A", "B"].map((n) => db.product.create({ data: { storeId, name: `Some ${n}`, price: 1000 } })));
    for (const p of [a, b]) await createReport(input("PRODUCT", p.id), { visitor: `${TAG}-ip5` });
    const [ra, rb] = await Promise.all([a, b].map((p) => db.report.findFirstOrThrow({ where: { productId: p.id } })));
    await db.product.deleteMany({ where: { id: { in: [a.id, b.id] } } });
    const open = (await listReports()).open.filter((r) => r.id === ra.id || r.id === rb.id);
    expect(open.map((r) => [r.target, r.product])).toEqual([["PRODUCT", null], ["PRODUCT", null]]);
    expect(await resolveReports(ra.id, "NONE")).toBe(1);
    expect(await db.report.count({ where: { id: rb.id, status: "OPEN" } })).toBe(1);
  });

  it("item de loja excluída não é denunciado; conta apagada não leva a denúncia junto", async () => {
    const item = await db.product.create({ data: { storeId, name: "Item da conta", price: 1000 } });
    const u = await db.user.create({ data: { name: "Vai sair", email: `${TAG}-sai@example.com`, passwordHash: "x" } });
    await createReport(input("PRODUCT", item.id), { userId: u.id });
    await db.user.delete({ where: { id: u.id } });
    expect(await db.report.findFirst({ where: { productId: item.id } })).toMatchObject({ reporterId: null, status: "OPEN" });
    await db.store.update({ where: { id: storeId }, data: { deletedAt: new Date(), status: "DELETED" } });
    expect(await createReport(input("PRODUCT", item.id), { visitor: `${TAG}-ip6` })).toMatchObject({ ok: false });
    await db.store.update({ where: { id: storeId }, data: { deletedAt: null, status: "ACTIVE" } });
  });
});
