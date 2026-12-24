/**
 * WhatsApp da loja contra o banco (lojas criadas só para estes testes, prefixo "wa-vt", apagadas no fim).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { openToken } from "@/lib/oauth";
import {
  WhatsAppError,
  connByPhoneNumberId,
  contactInWindow,
  disconnectStore,
  markBotReplied,
  markDisconnected,
  pruneContacts,
  recordEcho,
  recordInbound,
  saveConnection,
} from "@/lib/whatsapp/store";
import { purgeOldData } from "@/lib/retention";

const TAG = `wa-vt-${randomUUID().slice(0, 8)}`;
let storeA = "";
let storeB = "";
const PN = `PN-${TAG}`;

beforeAll(async () => {
  const category = await db.category.findUniqueOrThrow({ where: { slug: "lanches" }, select: { id: true } });
  const owner = await db.user.create({ data: { name: "WA", email: `${TAG}@teste.local`, passwordHash: "x", role: "MERCHANT" } });
  storeA = (await db.store.create({ data: { slug: `${TAG}-a`, ownerId: owner.id, categoryId: category.id, name: "Loja A" } })).id;
  storeB = (await db.store.create({ data: { slug: `${TAG}-b`, ownerId: owner.id, categoryId: category.id, name: "Loja B" } })).id;
});

afterAll(async () => {
  await db.store.deleteMany({ where: { slug: { startsWith: TAG } } });
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
  await db.$disconnect();
});

describe("conectar e desconectar", () => {
  it("guarda o token cifrado e acha a loja pelo número", async () => {
    await saveConnection(storeA, { wabaId: `W-${TAG}`, phoneNumberId: PN, displayPhone: "+55 18 99999-0000", verifiedName: "Loja A", token: "tok-segredo" });
    const row = await db.storeWhatsApp.findUniqueOrThrow({ where: { storeId: storeA } });
    expect(row.accessToken).not.toContain("tok-segredo");
    expect(openToken(row.accessToken)).toBe("tok-segredo");
    const conn = await connByPhoneNumberId(PN);
    expect(conn).toMatchObject({ storeId: storeA, token: "tok-segredo", autoReply: true, statusUpdates: true, store: { name: "Loja A" } });
  });

  it("o mesmo número não entra em outra loja", async () => {
    await expect(
      saveConnection(storeB, { wabaId: "W2", phoneNumberId: PN, displayPhone: "", verifiedName: "", token: "t" }),
    ).rejects.toBeInstanceOf(WhatsAppError);
  });

  it("o número de uma loja excluída fica livre, e a ligação antiga sai com os contatos", async () => {
    await recordInbound(storeA, { waId: "5518944440000", name: "", messageId: "wamid.0", at: new Date() });
    await db.store.update({ where: { id: storeA }, data: { status: "DELETED", deletedAt: new Date() } });
    await saveConnection(storeB, { wabaId: `W-${TAG}`, phoneNumberId: PN, displayPhone: "", verifiedName: "", token: "t" });
    expect(await connByPhoneNumberId(PN)).toMatchObject({ storeId: storeB });
    expect(await db.storeWhatsApp.count({ where: { storeId: storeA } })).toBe(0);
    expect(await db.whatsAppContact.count({ where: { storeId: storeA } })).toBe(0);
    // volta ao estado que os próximos testes esperam
    await disconnectStore(storeB);
    await db.store.update({ where: { id: storeA }, data: { status: "ACTIVE", deletedAt: null } });
    await saveConnection(storeA, { wabaId: `W-${TAG}`, phoneNumberId: PN, displayPhone: "", verifiedName: "", token: "t" });
  });

  it("reconectar a mesma loja troca o número e volta a CONNECTED", async () => {
    await markDisconnected(`W-${TAG}`, "PRIMARY_INACTIVITY");
    expect(await connByPhoneNumberId(PN)).toBeNull(); // desconectado não responde nada
    await saveConnection(storeA, { wabaId: `W-${TAG}`, phoneNumberId: PN, displayPhone: "", verifiedName: "", token: "novo" });
    expect(await connByPhoneNumberId(PN)).toMatchObject({ token: "novo" });
  });
});

describe("contatos", () => {
  const t0 = new Date("2026-12-21T12:00:00Z");

  it("primeira mensagem cria o contato; o mesmo aviso de novo é repetido", async () => {
    const ev = { waId: "5518997123456", name: "Maria", messageId: "wamid.1", at: t0 };
    const first = await recordInbound(storeA, ev);
    expect(first).toMatchObject({ duplicate: false, contact: { lastBotReplyAt: null, pausedUntil: null } });
    const again = await recordInbound(storeA, ev);
    expect(again.duplicate).toBe(true);
  });

  it("robô respondeu e lojista assumiu: o contato devolve os horários de antes desta mensagem", async () => {
    const c = await db.whatsAppContact.findUniqueOrThrow({ where: { storeId_waId: { storeId: storeA, waId: "5518997123456" } } });
    await markBotReplied(c.id, t0);
    await recordEcho(storeA, "5518997123456", new Date(t0.getTime() + 60_000));
    const next = await recordInbound(storeA, { waId: "5518997123456", name: "", messageId: "wamid.2", at: new Date(t0.getTime() + 120_000) });
    expect(next.duplicate).toBe(false);
    expect(next.contact.lastBotReplyAt?.getTime()).toBe(t0.getTime());
    expect(next.contact.pausedUntil?.getTime()).toBe(t0.getTime() + 60_000 + 2 * 3_600_000);
    // nome vazio não apaga o que já tinha
    expect((await db.whatsAppContact.findUniqueOrThrow({ where: { id: c.id } })).name).toBe("Maria");
  });

  it("janela de 24 h pelo telefone do pedido (com ou sem o 9)", async () => {
    await recordInbound(storeA, { waId: "551897770000", name: "", messageId: "wamid.3", at: t0 });
    expect(await contactInWindow(storeA, "(18) 99777-0000", new Date(t0.getTime() + 3_600_000))).toBe("551897770000");
    expect(await contactInWindow(storeA, "18997770000", new Date(t0.getTime() + 24 * 3_600_000))).toBeNull();
    expect(await contactInWindow(storeB, "18997770000", new Date(t0.getTime() + 60_000))).toBeNull();
  });

  it("limpeza: some quem não escreve há 90 dias", async () => {
    await recordInbound(storeA, { waId: "5518911110000", name: "", messageId: "wamid.4", at: new Date("2026-08-01T00:00:00Z") });
    const removed = await pruneContacts(new Date("2026-12-21T00:00:00Z"));
    expect(removed).toBeGreaterThanOrEqual(1);
    expect(await db.whatsAppContact.count({ where: { storeId: storeA, waId: "5518911110000" } })).toBe(0);
    expect(await db.whatsAppContact.count({ where: { storeId: storeA, waId: "5518997123456" } })).toBe(1);
  });

  it("limpeza: a pausa de quem o lojista acabou de chamar fica até vencer", async () => {
    const now = new Date("2026-12-21T12:00:00Z");
    await recordEcho(storeA, "5518933330000", now);
    const count = () => db.whatsAppContact.count({ where: { storeId: storeA, waId: "5518933330000" } });
    await pruneContacts(new Date(now.getTime() + 17 * 60_000));
    expect(await count()).toBe(1);
    await pruneContacts(new Date(now.getTime() + 24 * 3_600_000));
    expect(await count()).toBe(0);
  });

  it("a faxina diária (cron) também apaga os contatos antigos", async () => {
    await recordInbound(storeA, { waId: "5518922220000", name: "", messageId: "wamid.5", at: new Date("2026-08-02T00:00:00Z") });
    const r = await purgeOldData(new Date("2026-12-21T00:00:00Z"));
    expect(r.whatsappContacts).toBeGreaterThanOrEqual(1);
    expect(await db.whatsAppContact.count({ where: { storeId: storeA, waId: "5518922220000" } })).toBe(0);
  });

  it("desconectar apaga a ligação e os contatos", async () => {
    await disconnectStore(storeA);
    expect(await db.storeWhatsApp.count({ where: { storeId: storeA } })).toBe(0);
    expect(await db.whatsAppContact.count({ where: { storeId: storeA } })).toBe(0);
  });
});
