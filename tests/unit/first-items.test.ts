/** Loja que ainda não tem o que vender: quem conta como vazia e o que o aviso de aprovação diz. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const { findUnique, push, email } = vi.hoisted(() => ({ findUnique: vi.fn(), push: vi.fn(), email: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { store: { findUnique } } }));
vi.mock("@/lib/push", () => ({ sendPushToUser: push, notifyAdmins: vi.fn() }));
vi.mock("@/lib/email", async (original) => ({ ...(await original<typeof import("@/lib/email")>()), sendEmail: email }));

import { missingItems } from "@/lib/store-readiness";
import { notifyOwnerApproved } from "@/lib/store-verification/run";

const shop = { catalogOnRequest: false, sellsVehicles: false, offersServices: false, category: { slug: "mercado" } };

describe("missingItems", () => {
  it("só loja que precisa de produtos e não tem nenhum", () => {
    expect(missingItems(shop, 0)).toBe("produtos");
    expect(missingItems(shop, 1)).toBeNull();
    expect(missingItems({ ...shop, catalogOnRequest: true }, 0)).toBeNull();
    expect(missingItems({ ...shop, sellsVehicles: true }, 0)).toBeNull();
  });
  it("prestador cadastra serviços", () => {
    expect(missingItems({ ...shop, offersServices: true }, 0)).toBe("serviços");
    expect(missingItems({ ...shop, category: { slug: "beleza" } }, 0)).toBe("serviços");
  });
});

describe("aviso de loja aprovada", () => {
  const store = { id: "s1", name: "Loja X", ownerId: "u1", owner: { email: "dono@exemplo.test" } };
  const usual = { title: "Sua loja foi aprovada!", body: "Loja X já aparece no Vitraa. Capriche nas fotos e nos produtos.", url: "/painel" };
  const send = async (row: object | null) => {
    findUnique.mockResolvedValue(row);
    await notifyOwnerApproved(store);
    const [to, subject, html, text] = email.mock.calls[0];
    return { push: push.mock.calls[0][1], to, subject, html, text };
  };
  beforeEach(() => {
    vi.clearAllMocks();
    push.mockResolvedValue(undefined);
    email.mockResolvedValue(true);
  });

  it("sem produtos: pede os primeiros e abre o cadastro, no celular e no e-mail", async () => {
    const m = await send({ ...shop, _count: { products: 0 } });
    expect(m.push).toMatchObject({ title: usual.title, body: "Loja X já aparece no Vitraa. Agora cadastre seus primeiros produtos.", url: "/painel/produtos" });
    expect(m).toMatchObject({ to: "dono@exemplo.test", subject: "Sua loja foi aprovada · Loja X" });
    expect(m.text).toContain("ainda não tem nenhum produto");
    expect(m.html).toContain("Cadastrar produtos");
    expect(m.html).toMatch(/\/painel\/produtos"/);
  });

  it("prestador sem serviços: fala de serviços", async () => {
    const m = await send({ ...shop, offersServices: true, _count: { products: 0 } });
    expect(m.push.body).toBe("Loja X já aparece no Vitraa. Agora cadastre seus primeiros serviços.");
    expect(m.text).toContain("ainda não tem nenhum serviço");
    expect(m.html).toContain("Cadastrar serviços");
    expect(m.text).not.toContain("nenhum produto");
  });

  it("com itens, garagem ou sob consulta: o aviso de sempre", async () => {
    for (const row of [
      { ...shop, _count: { products: 3 } },
      { ...shop, sellsVehicles: true, _count: { products: 0 } },
      { ...shop, catalogOnRequest: true, _count: { products: 0 } },
    ]) {
      vi.clearAllMocks();
      const m = await send(row);
      expect(m.push).toMatchObject(usual);
      expect(m.text).toContain("Confira se o horário, os preços e as fotos estão certos.");
      expect(m.html).not.toContain("/painel/produtos");
    }
  });

  it("banco fora na hora do aviso: avisa do mesmo jeito", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    findUnique.mockRejectedValue(new Error("fora"));
    await notifyOwnerApproved(store);
    expect(push.mock.calls[0][1]).toMatchObject(usual);
    expect(email).toHaveBeenCalledTimes(1);
    quiet.mockRestore();
  });
});
