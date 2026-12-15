/**
 * Entrar com Google/Apple contra o banco: liga, cria e recusa contas.
 * Usa e-mails de teste próprios e apaga tudo no fim.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { loginWithProfile } from "@/lib/social-login";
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
