/** Admin aprova ou recusa a loja na mão: o lojista fica sabendo por push e por e-mail (na recusa, com o motivo). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

vi.mock("@/lib/auth", () => ({ requireAdmin: async () => ({ id: "admin" }) }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));
// fora de uma requisição do Next, o after() roda na hora
const pending: Promise<unknown>[] = [];
vi.mock("next/server", async (orig) => ({ ...(await orig<typeof import("next/server")>()), after: (fn: () => unknown) => void pending.push(Promise.resolve().then(fn)) }));

const pushes: { userId: string; title: string; body: string }[] = [];
vi.mock("@/lib/push", async (orig) => ({
  ...(await orig<typeof import("@/lib/push")>()),
  sendPushToUser: async (userId: string, p: { title: string; body: string }) => (pushes.push({ userId, ...p }), { sent: 1, removed: 0 }),
}));

const { approveStore, rejectStore } = await import("@/app/admin/lojas/actions");

const TAG = `review-${randomUUID().slice(0, 8)}`;
let ownerId: string;
let categoryId: string;
const mails: { to: string[]; subject: string; text: string }[] = [];

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const newStore = async (status: "PENDING" | "REJECTED" = "PENDING") =>
  (
    await db.store.create({
      data: { slug: `${TAG}-${randomUUID().slice(0, 4)}`, ownerId, categoryId, name: "Loja em Análise", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status },
      select: { id: true },
    })
  ).id;

beforeAll(async () => {
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  categoryId = (await db.category.findFirstOrThrow({ select: { id: true } })).id;
  vi.stubEnv("RESEND_API_KEY", "teste-sem-uso");
  vi.stubEnv("EMAIL_FROM", "Vitraa <teste@exemplo.test>");
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    if (String(url).startsWith("https://api.resend.com/")) mails.push(JSON.parse(String(init?.body)));
    return Response.json({ id: "x" });
  });
});
beforeEach(() => {
  pushes.length = 0;
  mails.length = 0;
});

afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await db.store.deleteMany({ where: { ownerId } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("aprovar ou recusar na mão", () => {
  // o e-mail é o canal que sempre existe: loja em análise ainda não foi convidada a ligar os avisos do celular
  it.each(["PENDING", "REJECTED"] as const)("aprovar (loja %s) avisa o lojista no celular e por e-mail", async (status) => {
    const id = await newStore(status);
    expect((await approveStore({ ok: false, message: "" }, fd({ id })))?.ok).toBe(true);
    await Promise.all(pending);
    expect(pushes).toEqual([expect.objectContaining({ userId: ownerId, title: "Sua loja foi aprovada!" })]);
    expect(mails.map((m) => [m.to, m.subject])).toEqual([[[`${TAG}@teste.vitraa`], "Sua loja foi aprovada · Loja em Análise"]]);
    expect(mails[0].text).toContain("Loja em Análise já aparece no Vitraa");
    expect(mails[0].text).toMatch(/\/painel\b/);
  });

  it("recusar guarda o motivo escrito pelo admin e avisa o lojista por push e e-mail", async () => {
    const id = await newStore();
    const reason = "O CNPJ informado é de outra cidade. Mande o comprovante de endereço.";
    expect((await rejectStore({ ok: false, message: "" }, fd({ id, reason })))?.ok).toBe(true);
    await Promise.all(pending);
    expect((await db.store.findUniqueOrThrow({ where: { id } })).rejectReason).toBe(reason);
    expect(pushes[0]).toMatchObject({ userId: ownerId, title: "Não conseguimos aprovar sua loja" });
    expect(pushes[0].body).toContain("comprovante");
    expect(mails.some((m) => m.to.includes(`${TAG}@teste.vitraa`) && m.text.includes("comprovante"))).toBe(true);
  });
});
