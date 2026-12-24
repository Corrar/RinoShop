/** Admin → Usuários: trocar o papel de uma conta sem deixar loja órfã nem link de senha valendo. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const TAG = `admusr-${randomUUID().slice(0, 8)}`;
let me: { id: string };

vi.mock("@/lib/auth", () => ({ requireAdmin: async () => me }));
vi.mock("@/lib/public-cache", () => ({ revalidatePath: () => undefined }));

const { setUserRole } = await import("@/app/admin/usuarios/actions");
const { createAuthLink, findAuthToken } = await import("@/lib/tokens");
const { revokeAllSessions } = await import("@/lib/revoke");

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const user = (n: string, role: "MERCHANT" | "ADMIN" = "MERCHANT") =>
  db.user.create({ data: { email: `${TAG}-${n}@teste.vitraa`, name: n, passwordHash: "x", role }, select: { id: true } });

let categoryId: string;
beforeAll(async () => {
  me = await user("admin", "ADMIN");
  categoryId = (await db.category.findFirstOrThrow({ select: { id: true } })).id;
});

afterAll(async () => {
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("setUserRole", () => {
  it("não rebaixa para consumidor quem tem loja no ar: os pedidos ficariam sem ninguém para ver", async () => {
    const m = await user("lojista");
    await db.store.create({
      data: { slug: `${TAG}-loja`, ownerId: m.id, categoryId, name: "Loja do Teste", whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro", status: "ACTIVE" },
    });
    const r = await setUserRole({ ok: false, message: "" }, fd({ id: m.id, role: "CUSTOMER" }));
    expect(r?.ok).toBe(false);
    expect(r?.message).toContain("Loja do Teste");
    // suspender não basta (a loja suspensa pode voltar ao ar): o aviso não pode prometer isso
    expect(r?.message).not.toMatch(/suspend/i);
    expect((await db.user.findUniqueOrThrow({ where: { id: m.id } })).role).toBe("MERCHANT");

    // loja excluída: pode
    await db.store.updateMany({ where: { ownerId: m.id }, data: { status: "DELETED", deletedAt: new Date() } });
    expect((await setUserRole({ ok: false, message: "" }, fd({ id: m.id, role: "CUSTOMER" })))?.ok).toBe(true);
  });

  it("virar administrador invalida os links de senha e de convite ainda pendentes", async () => {
    const m = await user("colaborador");
    const invite = await createAuthLink(m.id, "INVITE");
    const reset = await createAuthLink(m.id, "RESET");
    const raw = (url: string) => url.split("/").at(-1)!;
    expect(await findAuthToken(raw(reset.url))).not.toBeNull();

    expect((await setUserRole({ ok: false, message: "" }, fd({ id: m.id, role: "ADMIN" })))?.ok).toBe(true);
    expect(await findAuthToken(raw(invite.url))).toBeNull();
    expect(await findAuthToken(raw(reset.url))).toBeNull();
  });

  it("derrubar as sessões (celular perdido) também invalida o link de senha pendente", async () => {
    const m = await user("perdeu");
    const reset = await createAuthLink(m.id, "RESET");
    await revokeAllSessions(m.id);
    expect(await findAuthToken(reset.url.split("/").at(-1)!)).toBeNull();
  });
});
