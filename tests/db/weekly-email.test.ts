/** Página "Não quero mais receber" do lembrete semanal: abrir não muda nada; o botão liga e desliga. */
import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/cache", async (original) => ({ ...(await original<typeof import("next/cache")>()), refresh }));

const { weeklyEmailToken } = await import("@/lib/weekly-email");
const { setWeeklyEmail } = await import("@/app/email/lembrete-semanal/actions");
const { default: Page, metadata } = await import("@/app/email/lembrete-semanal/page");

const TAG = `semail-${randomUUID().slice(0, 8)}`;
let ownerId = "", storeId = "", otherId = "";
const weekly = async (id = storeId) => (await db.store.findUniqueOrThrow({ where: { id }, select: { weeklyEmail: true } })).weeklyEmail;
const open = async (loja?: string, t?: string) =>
  renderToStaticMarkup(await Page({ searchParams: Promise.resolve({ ...(loja ? { loja } : {}), ...(t ? { t } : {}) }) }));
const form = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};

beforeAll(async () => {
  vi.stubEnv("AUTH_SECRET", "segredo-de-teste-com-mais-de-32-letras");
  ownerId = (await db.user.create({ data: { email: `${TAG}@teste.vitraa`, name: "Dono", passwordHash: "x", role: "MERCHANT" }, select: { id: true } })).id;
  const category = await db.category.findFirstOrThrow({ select: { id: true } });
  const mk = (slug: string) =>
    db.store.create({
      data: { slug, ownerId, categoryId: category.id, name: `Loja ${slug}`, whatsapp: "18990000000", city: "Rinópolis", state: "SP", address: "Rua A, 1", neighborhood: "Centro" },
      select: { id: true },
    });
  storeId = (await mk(TAG)).id;
  otherId = (await mk(`${TAG}-b`)).id;
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await db.store.deleteMany({ where: { id: { in: [storeId, otherId] } } });
  await db.user.delete({ where: { id: ownerId } });
  await db.$disconnect();
});

describe("não quero mais receber o lembrete semanal", () => {
  it("abrir o link só mostra o botão (antivírus de e-mail abre links)", async () => {
    const html = await open(storeId, weeklyEmailToken(storeId));
    expect(html).toContain(`Loja ${TAG}`);
    expect(html).toContain("Não quero mais receber");
    expect(await weekly()).toBe(true);
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("o botão desliga só esta loja; dá para ligar de novo na mesma página", async () => {
    const t = weeklyEmailToken(storeId);
    await setWeeklyEmail(form({ loja: storeId, t, ligar: "0" }));
    expect(await weekly()).toBe(false);
    expect(await weekly(otherId)).toBe(true);
    expect(refresh).toHaveBeenCalled();
    expect(await open(storeId, t)).toContain("Voltar a receber");
    await setWeeklyEmail(form({ loja: storeId, t, ligar: "1" }));
    expect(await weekly()).toBe(true);
  });

  it("código errado, de outra loja ou faltando: nada muda e a página explica sem dizer o nome da loja", async () => {
    for (const t of [weeklyEmailToken(otherId), "x", ""]) {
      await setWeeklyEmail(form({ loja: storeId, t, ligar: "0" }));
      expect(await weekly()).toBe(true);
      const html = await open(storeId, t);
      expect(html).toContain("Este link não vale mais");
      expect(html).not.toContain(`Loja ${TAG}`);
      expect(html).not.toContain("<form");
    }
  });

  it("loja que saiu do Vitraa: mesma mensagem amigável", async () => {
    expect(await open("nao-existe", weeklyEmailToken("nao-existe"))).toContain("Este link não vale mais");
  });
});
