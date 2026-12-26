/**
 * Entrar com Google/Apple contra o banco: liga, cria e recusa contas.
 * Usa e-mails de teste próprios e apaga tudo no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { appleAccountEvent, loginWithProfile } from "@/lib/social-login";
import { TERMS_VERSION } from "@/lib/legal";
import { openToken, type OAuthProfile } from "@/lib/oauth";

const TAG = `social-${randomUUID().slice(0, 8)}`;
const mail = (n: string) => `${TAG}-${n}@teste.vitraa`;

const profile = (over: Partial<OAuthProfile>): OAuthProfile => ({
  provider: "google",
  subject: `${TAG}-${randomUUID()}`,
  email: mail("novo"),
  emailVerified: true,
  name: "Pessoa Teste",
  refreshToken: null,
  ...over,
});

beforeAll(() => {
  process.env.AUTH_SECRET ||= "y".repeat(48);
});

afterAll(async () => {
  await db.user.deleteMany({ where: { email: { startsWith: TAG } } });
});

describe("entrar com Google/Apple", () => {
  it("cria conta de cliente sem senha e liga a conta externa", async () => {
    const p = profile({ email: mail("cria") });
    const r = await loginWithProfile(p);
    expect(r.ok && r.created).toBe(true);
    const u = await db.user.findUniqueOrThrow({ where: { email: p.email }, include: { oauthAccounts: true } });
    expect(u).toMatchObject({ role: "CUSTOMER", passwordSet: false, name: "Pessoa Teste" });
    // a tela de entrar com Google avisa: continuar é aceitar os termos (fica registrado)
    expect(u.termsVersion).toBe(TERMS_VERSION);
    expect(u.termsAcceptedAt).toBeInstanceOf(Date);
    expect(u.oauthAccounts).toHaveLength(1);
    expect(u.oauthAccounts[0]).toMatchObject({ provider: "GOOGLE", subject: p.subject });

    // segunda vez: mesma conta, nada novo
    const again = await loginWithProfile(p);
    expect(again.ok && !again.created && again.user.id === u.id).toBe(true);
    expect(await db.user.count({ where: { email: p.email } })).toBe(1);
  });

  it("e-mail confirmado de uma conta existente: liga nela e desliga a senha que nunca provou o e-mail", async () => {
    const existing = await db.user.create({ data: { name: "Já Tinha", email: mail("existe"), passwordHash: "x", role: "MERCHANT" } });
    const r = await loginWithProfile(profile({ email: mail("existe"), provider: "apple", refreshToken: "rt-1" }));
    expect(r.ok && r.user.id === existing.id && r.user.role === "MERCHANT").toBe(true);
    const acc = await db.oAuthAccount.findFirstOrThrow({ where: { userId: existing.id } });
    expect(acc.provider).toBe("APPLE");
    // o refresh token não fica legível no banco
    expect(acc.refreshToken).not.toContain("rt-1");
    expect(openToken(acc.refreshToken!)).toBe("rt-1");
    const after = await db.user.findUniqueOrThrow({ where: { id: existing.id } });
    // quem criou a conta antes com uma senha só dele perde o acesso (senha e sessões)
    expect(after.passwordSet).toBe(false);
    expect(after.passwordHash).not.toBe("x");
    expect(after.sessionVersion).toBe(existing.sessionVersion + 1);
    expect(r.ok && r.user.sessionVersion).toBe(existing.sessionVersion + 1);
    // na segunda vez entra pela conta já ligada, sem mexer de novo
    const again = await loginWithProfile(profile({ email: mail("existe"), provider: "apple" }));
    expect(again.ok && again.user.sessionVersion).toBe(existing.sessionVersion + 1);
  });

  it("diz que a senha foi desligada só na vez em que desligou", async () => {
    await db.user.create({ data: { name: "Tinha Senha", email: mail("aviso"), passwordHash: "x", role: "MERCHANT" } });
    const p = profile({ email: mail("aviso") });
    const first = await loginWithProfile(p);
    expect(first.ok && first.passwordTurnedOff).toBe(true);
    const second = await loginWithProfile(p);
    expect(second.ok && second.passwordTurnedOff).toBeFalsy();
    // conta nova e conta que já estava sem senha: não havia o que desligar
    const created = await loginWithProfile(profile({ email: mail("aviso-nova") }));
    expect(created.ok && created.passwordTurnedOff).toBeFalsy();
    const other = await loginWithProfile(profile({ email: mail("aviso-nova"), provider: "apple" }));
    expect(other.ok && other.passwordTurnedOff).toBeFalsy();
  });

  it("e-mail já provado por outro provedor: a senha criada depois é de quem é dono, e continua", async () => {
    // entrou com o Google (o e-mail ficou provado) e depois criou uma senha pelo link do e-mail
    const r = await loginWithProfile(profile({ email: mail("provado") }));
    if (!r.ok) throw new Error("devia criar");
    const before = await db.user.update({ where: { id: r.user.id }, data: { passwordHash: "senha-do-dono", passwordSet: true } });
    await db.pushSubscription.create({ data: { userId: before.id, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}-provado`, p256dh: "k", auth: "a" } });
    const apple = await loginWithProfile(profile({ email: mail("provado"), provider: "apple" }));
    expect(apple.ok && apple.passwordTurnedOff).toBeFalsy();
    expect(await db.user.findUniqueOrThrow({ where: { id: before.id } })).toMatchObject({ passwordHash: "senha-do-dono", passwordSet: true, sessionVersion: before.sessionVersion });
    expect(await db.pushSubscription.count({ where: { userId: before.id } })).toBe(1);
    expect(await db.oAuthAccount.count({ where: { userId: before.id } })).toBe(2);
  });

  it("ligação de antes de a senha antiga ser desligada não prova nada: a senha cai", async () => {
    const r = await loginWithProfile(profile({ email: mail("ligada-antes") }));
    if (!r.ok) throw new Error("devia criar");
    await db.oAuthAccount.updateMany({ where: { userId: r.user.id }, data: { createdAt: new Date("2026-12-15T10:00:00Z") } });
    await db.user.update({ where: { id: r.user.id }, data: { passwordHash: "senha-de-quem", passwordSet: true } });
    const apple = await loginWithProfile(profile({ email: mail("ligada-antes"), provider: "apple" }));
    expect(apple.ok && apple.passwordTurnedOff).toBe(true);
    expect((await db.user.findUniqueOrThrow({ where: { id: r.user.id } })).passwordSet).toBe(false);
  });

  it("dono do e-mail assume a conta: aparelho e links de quem a criou antes deixam de valer", async () => {
    const u = await db.user.create({ data: { name: "Pré", email: mail("assume"), passwordHash: "x", role: "MERCHANT" } });
    await db.pushSubscription.create({ data: { userId: u.id, endpoint: `https://fcm.googleapis.com/fcm/send/${TAG}`, p256dh: "k", auth: "a" } });
    await db.authToken.create({ data: { userId: u.id, type: "INVITE", tokenHash: `${TAG}-convite`, expiresAt: new Date(Date.now() + 86_400_000) } });
    expect((await loginWithProfile(profile({ email: mail("assume") }))).ok).toBe(true);
    expect(await db.pushSubscription.count({ where: { userId: u.id } })).toBe(0);
    expect(await db.authToken.count({ where: { userId: u.id, usedAt: null } })).toBe(0);
  });

  it("e-mail não confirmado pelo provedor não liga em conta de ninguém", async () => {
    await db.user.create({ data: { name: "Alvo", email: mail("alvo"), passwordHash: "x" } });
    const r = await loginWithProfile(profile({ email: mail("alvo"), emailVerified: false }));
    expect(r).toEqual({ ok: false, reason: "unverified" });
    expect(await db.oAuthAccount.count({ where: { email: mail("alvo") } })).toBe(0);
  });

  it("sem e-mail e sem conta ligada: recusa", async () => {
    expect(await loginWithProfile(profile({ email: "" }))).toEqual({ ok: false, reason: "no_email" });
  });

  it("conta desativada não entra", async () => {
    const p = profile({ email: mail("off") });
    const r = await loginWithProfile(p);
    if (!r.ok) throw new Error("devia criar");
    await db.user.update({ where: { id: r.user.id }, data: { active: false } });
    expect(await loginWithProfile(p)).toEqual({ ok: false, reason: "inactive" });
  });

  it("dois retornos ao mesmo tempo criam uma conta só", async () => {
    const p = profile({ email: mail("corrida") });
    const results = await Promise.all([loginWithProfile(p), loginWithProfile(p), loginWithProfile(p)]);
    expect(results.every((r) => r.ok)).toBe(true);
    expect(await db.user.count({ where: { email: p.email } })).toBe(1);
  });
});

describe("e-mail oculto da Apple e avisos da Apple", () => {
  it("quem esconde o e-mail e não manda nome vira 'Cliente', não o código do e-mail", async () => {
    const p = profile({ provider: "apple", email: `${TAG}-x7k2q@privaterelay.appleid.com`, name: "" });
    const r = await loginWithProfile(p);
    expect(r.ok && r.user.name).toBe("Cliente");
  });

  it("acesso revogado na Apple: desliga a conta Apple e encerra as sessões", async () => {
    const p = profile({ provider: "apple", email: mail("revoga") });
    const r = await loginWithProfile(p);
    if (!r.ok) throw new Error("login falhou");
    const before = await db.user.findUniqueOrThrow({ where: { id: r.user.id } });
    expect(await appleAccountEvent({ type: "consent-revoked", sub: p.subject })).toBe("unlinked");
    expect(await db.oAuthAccount.count({ where: { provider: "APPLE", subject: p.subject } })).toBe(0);
    const after = await db.user.findUniqueOrThrow({ where: { id: r.user.id } });
    expect(after.sessionVersion).toBe(before.sessionVersion + 1);
    // a conta no Vitraa continua (pedidos e histórico); dá para entrar de novo depois
    expect(after.active).toBe(true);
  });

  it("Apple ID apagado: mesmo tratamento; aviso repetido ou de outra pessoa é ignorado", async () => {
    const p = profile({ provider: "apple", email: mail("apaga") });
    await loginWithProfile(p);
    expect(await appleAccountEvent({ type: "account-delete", sub: p.subject })).toBe("unlinked");
    expect(await appleAccountEvent({ type: "account-delete", sub: p.subject })).toBe("ignored");
    expect(await appleAccountEvent({ type: "email-disabled", sub: p.subject })).toBe("ignored");
  });
});
